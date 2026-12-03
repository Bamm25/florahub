import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import { safeRevalidatePaths } from "@/lib/revalidate-safe";
import { updateFloristProfileSchema } from "@/lib/validations/schemas";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP GET untuk mengambil data profil toko florist beserta alamat
export const GET = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi dan verifikasi hak akses florist atau admin
    const { userId } = await requireAuth(request, ["FLORIST"]);

    // Cari data profil toko florist di database
    const profile = await prisma.floristProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        shopName: true,
        shopDescription: true,
        logo: true,
        banner: true,
        defaultAddressId: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    // Validasi keberadaan profil toko florist
    if (!profile) {
      return NextResponse.json(
        {
          success: false,
          message: "FloristProfile tidak ditemukan",
        },
        { status: 404 },
      );
    }

    // Ambil data akun pengguna florist
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        phone: true,
      },
    });

    // Ambil seluruh daftar alamat penjemputan florist
    const addresses = await prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });

    // Kembalikan respon sukses data profil florist
    return NextResponse.json({
      success: true,
      message: "Florist profile berhasil diambil",
      data: {
        profile,
        user,
        addresses,
      },
    });
  } catch (error) {
    // Tangani error otorisasi atau internal server error
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      { success: false, message: "Gagal mengambil florist profile" },
      { status: 500 },
    );
  }
}, { entity: "FloristProfile" });

// Handler HTTP PUT untuk memperbarui data informasi profil toko florist
export const PUT = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi dan verifikasi hak akses florist atau admin
    const { userId } = await requireAuth(request, ["FLORIST"]);

    // Parsing dan validasi request body menggunakan skema Zod
    const body = await request.json();
    const validated = updateFloristProfileSchema.parse(body);

    // Cari data profil toko florist eksisting
    const profile = await prisma.floristProfile.findUnique({
      where: { userId },
    });
    if (!profile) {
      return NextResponse.json(
        { success: false, message: "Profil florist tidak ditemukan" },
        { status: 404 },
      );
    }

    const trimmedShopName = validated.shopName?.trim();

    // Perbarui data informasi toko florist dan sinkronkan nama akun pemilik toko
    const updatedProfile = await prisma.$transaction(async (tx) => {
      const nextProfile = await tx.floristProfile.update({
        where: { userId },
        data: {
          shopName: trimmedShopName,
          shopDescription: validated.shopDescription,
          logo: validated.logo,
          banner: validated.banner,
        },
      });

      if (trimmedShopName) {
        await tx.user.update({
          where: { id: userId },
          data: { name: trimmedShopName },
        });
      }

      return nextProfile;
    });

    safeRevalidatePaths(["/", "/products", "/stores", `/stores/${userId}`]);

    // Kembalikan respon sukses pembaruan profil toko
    return NextResponse.json({
      success: true,
      message: "Shop info berhasil diperbarui",
      data: { profile: updatedProfile },
    });
  } catch (error) {
    // Tangani error validasi Zod, otorisasi, atau internal server error
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation error",
          errors: error.issues,
        },
        { status: 400 },
      );
    }
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      { success: false, message: "Gagal memperbarui shop info" },
      { status: 500 },
    );
  }
}, { entity: "FloristProfile" });
