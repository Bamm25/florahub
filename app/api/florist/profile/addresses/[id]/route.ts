import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import { safeRevalidatePaths } from "@/lib/revalidate-safe";
import { updateAddressSchema } from "@/lib/validations/schemas";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

const floristUpdateAddressSchema = updateAddressSchema.extend({
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "Kode pos harus terdiri dari tepat 5 digit angka.")
    .optional(),
});

// Handler HTTP PUT untuk memperbarui data alamat florist berdasarkan ID
export const PUT = withApiGuard(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  try {
    // Autentikasi dan verifikasi hak akses florist
    const { userId } = await requireAuth(request, ["FLORIST"]);
    // Ambil parameter ID alamat dari URL
    const { id } = await params;

    // Parsing dan validasi request body menggunakan skema Zod
    const body = await request.json();
    const validated = floristUpdateAddressSchema.parse(body);

    // Cari data alamat eksisting di database
    const existingAddress = await prisma.address.findUnique({
      where: { id },
    });

    // Validasi keberadaan data alamat
    if (!existingAddress) {
      return NextResponse.json(
        {
          success: false,
          message: "Alamat tidak ditemukan",
        },
        { status: 404 },
      );
    }

    // Validasi hak kepemilikan alamat oleh pengguna
    if (existingAddress.userId !== userId) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: Alamat ini bukan milik Anda",
        },
        { status: 403 },
      );
    }

    // Perbarui data alamat di database
    const updatedAddress = await prisma.address.update({
      where: { id },
      data: validated,
    });

    safeRevalidatePaths(["/stores", `/stores/${userId}`]);

    // Kembalikan respon sukses pembaruan data alamat
    return NextResponse.json({
      success: true,
      message: "Alamat berhasil diperbarui",
      data: { address: updatedAddress },
    });
  } catch (error) {
    // Tangani error validasi Zod, otorisasi, atau internal server error
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: error.issues[0]?.message || "Validation error",
          errors: error.issues,
        },
        { status: 400 },
      );
    }
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      { success: false, message: "Gagal memperbarui alamat" },
      { status: 500 },
    );
  }
}, { entity: "Address" });

// Handler HTTP DELETE untuk menghapus alamat florist berdasarkan ID
export const DELETE = withApiGuard(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  try {
    // Autentikasi dan verifikasi hak akses florist
    const { userId } = await requireAuth(request, ["FLORIST"]);
    // Ambil parameter ID alamat dari URL
    const { id } = await params;

    // Cari data alamat eksisting di database
    const existingAddress = await prisma.address.findUnique({
      where: { id },
    });

    // Validasi keberadaan data alamat
    if (!existingAddress) {
      return NextResponse.json(
        {
          success: false,
          message: "Alamat tidak ditemukan",
        },
        { status: 404 },
      );
    }

    // Validasi hak kepemilikan alamat oleh pengguna
    if (existingAddress.userId !== userId) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: Alamat ini bukan milik Anda",
        },
        { status: 403 },
      );
    }

    // Validasi apakah alamat sudah pernah digunakan oleh pesanan
    const linkedOrders = await prisma.order.count({ where: { addressId: id } });
    if (linkedOrders > 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Alamat sudah dipakai oleh pesanan dan tidak dapat dihapus.",
        },
        { status: 400 },
      );
    }

    // Cegah penghapusan jika hanya tersisa satu alamat
    const totalAddresses = await prisma.address.count({ where: { userId } });
    if (totalAddresses <= 1) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tidak dapat menghapus alamat terakhir. Tambahkan alamat baru terlebih dahulu.",
        },
        { status: 400 },
      );
    }

    // Hapus alamat dan pastikan alamat utama tetap sinkron jika alamat default sebelumnya dihapus
    await prisma.$transaction(async (tx) => {
      const profile = await tx.floristProfile.findUnique({ where: { userId } });
      await tx.address.delete({ where: { id, userId } });

      if (existingAddress.isDefault || profile?.defaultAddressId === id) {
        const nextDefault = await tx.address.findFirst({
          where: { userId },
          orderBy: { createdAt: "desc" },
        });
        if (nextDefault) {
          await tx.address.update({
            where: { id: nextDefault.id, userId },
            data: { isDefault: true },
          });
        }
        if (profile) {
          await tx.floristProfile.update({
            where: { userId },
            data: { defaultAddressId: nextDefault?.id ?? null },
          });
        }
      }
    });

    safeRevalidatePaths(["/stores", `/stores/${userId}`]);

    // Kembalikan respon sukses penghapusan alamat
    return NextResponse.json({
      success: true,
      message: "Alamat berhasil dihapus",
    });
  } catch (error) {
    // Tangani error otorisasi atau internal server error
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      { success: false, message: "Gagal menghapus alamat" },
      { status: 500 },
    );
  }
}, { entity: "Address" });
