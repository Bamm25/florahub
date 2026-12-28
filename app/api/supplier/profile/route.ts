import { requireAuth } from "@/lib/middleware/requireAuth";
import { withApiGuard } from "@/lib/middleware/withApiGuard";
import prisma from "@/lib/prisma";
import { safeRevalidatePaths } from "@/lib/revalidate-safe";
import { reportServerError } from "@/lib/server-error-report";
import { evaluateSupplierPickupReadiness } from "@/lib/supply-chain/supplier-readiness";
import { updateSupplierProfileSchema } from "@/lib/validations/schemas";
import { NextResponse } from "next/server";
import { z } from "zod";

// Handler HTTP GET untuk mengambil profil akun supplier, daftar alamat kebun, dan status kesiapan pickup
export const GET = withApiGuard(
  async (request: Request) => {
    try {
      const { userId } = await requireAuth(request, ["SUPPLIER"]);

      const [user, addresses] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        }),
        prisma.address.findMany({
          where: { userId },
          orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
        }),
      ]);

      if (!user) {
        return NextResponse.json(
          { success: false, message: "Akun supplier tidak ditemukan" },
          { status: 404 },
        );
      }

      const defaultAddressId =
        addresses.find((address) => address.isDefault)?.id ??
        addresses[0]?.id ??
        null;
      const pickupReadiness = evaluateSupplierPickupReadiness(user, addresses);

      return NextResponse.json({
        success: true,
        message: "Profil supplier berhasil diambil",
        data: {
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            defaultAddressId,
          },
          addresses,
          pickupReadiness,
        },
      });
    } catch (error) {
      if (error instanceof Response || error instanceof NextResponse) {
        return error;
      }
      reportServerError("[GET /api/supplier/profile error]:", error);
      return NextResponse.json(
        { success: false, message: "Gagal mengambil profil supplier" },
        { status: 500 },
      );
    }
  },
  { entity: "User" },
);

// Handler HTTP PUT untuk memperbarui nama kebun dan nomor telepon kontak supplier
export const PUT = withApiGuard(
  async (request: Request) => {
    try {
      const { userId } = await requireAuth(request, ["SUPPLIER"]);

      const body = await request.json();
      const validated = updateSupplierProfileSchema.parse(body);

      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: {
          name: validated.name,
          phone: validated.phone,
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
        },
      });

      const addresses = await prisma.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      });

      const defaultAddressId =
        addresses.find((address) => address.isDefault)?.id ??
        addresses[0]?.id ??
        null;
      const pickupReadiness = evaluateSupplierPickupReadiness(
        updatedUser,
        addresses,
      );

      safeRevalidatePaths([
        "/supplier/dashboard",
        "/supplier/shipments",
        "/supplier/settings",
      ]);

      return NextResponse.json({
        success: true,
        message: "Profil dan kontak kebun berhasil diperbarui",
        data: {
          user: {
            id: updatedUser.id,
            name: updatedUser.name,
            email: updatedUser.email,
            phone: updatedUser.phone,
            defaultAddressId,
          },
          addresses,
          pickupReadiness,
        },
      });
    } catch (error) {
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
      if (error instanceof Response || error instanceof NextResponse) {
        return error;
      }
      reportServerError("[PUT /api/supplier/profile error]:", error);
      return NextResponse.json(
        { success: false, message: "Gagal memperbarui profil supplier" },
        { status: 500 },
      );
    }
  },
  { entity: "User" },
);
