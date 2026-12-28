import { requireAuth } from "@/lib/middleware/requireAuth";
import { withApiGuard } from "@/lib/middleware/withApiGuard";
import prisma from "@/lib/prisma";
import { safeRevalidatePaths } from "@/lib/revalidate-safe";
import { reportServerError } from "@/lib/server-error-report";
import { createSupplierAddressSchema } from "@/lib/validations/schemas";
import { NextResponse } from "next/server";
import { z } from "zod";

// Handler HTTP GET untuk mengambil daftar alamat penjemputan kebun milik supplier
export const GET = withApiGuard(
  async (request: Request) => {
    try {
      const { userId } = await requireAuth(request, ["SUPPLIER"]);

      const addresses = await prisma.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      });

      return NextResponse.json({
        success: true,
        message: "Daftar alamat penjemputan kebun berhasil diambil",
        data: { addresses },
      });
    } catch (error) {
      if (error instanceof Response || error instanceof NextResponse) {
        return error;
      }
      reportServerError("[GET /api/supplier/addresses error]:", error);
      return NextResponse.json(
        { success: false, message: "Gagal mengambil daftar alamat kebun" },
        { status: 500 },
      );
    }
  },
  { entity: "Address" },
);

// Handler HTTP POST untuk menambahkan alamat penjemputan kebun baru milik supplier
export const POST = withApiGuard(
  async (request: Request) => {
    try {
      const { userId } = await requireAuth(request, ["SUPPLIER"]);

      const body = await request.json();
      const validated = createSupplierAddressSchema.parse(body);

      const newAddress = await prisma.$transaction(async (tx) => {
        const existingCount = await tx.address.count({ where: { userId } });
        const makeDefault = existingCount === 0 || validated.isDefault;

        if (makeDefault && existingCount > 0) {
          await tx.address.updateMany({
            where: { userId, isDefault: true },
            data: { isDefault: false },
          });
        }

        return tx.address.create({
          data: {
            userId,
            label: validated.label,
            recipientName: validated.recipientName,
            phone: validated.phone,
            fullAddress: validated.fullAddress,
            city: validated.city,
            province: validated.province,
            postalCode: validated.postalCode,
            latitude: validated.latitude ?? null,
            longitude: validated.longitude ?? null,
            isDefault: makeDefault,
          },
        });
      });

      safeRevalidatePaths([
        "/supplier/dashboard",
        "/supplier/shipments",
        "/supplier/settings",
      ]);

      return NextResponse.json(
        {
          success: true,
          message: "Alamat penjemputan kebun berhasil ditambahkan",
          data: { address: newAddress },
        },
        { status: 201 },
      );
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
      reportServerError("[POST /api/supplier/addresses error]:", error);
      return NextResponse.json(
        { success: false, message: "Gagal menambahkan alamat kebun" },
        { status: 500 },
      );
    }
  },
  { entity: "Address" },
);
