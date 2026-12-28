import { requireAuth } from "@/lib/middleware/requireAuth";
import { withApiGuard } from "@/lib/middleware/withApiGuard";
import prisma from "@/lib/prisma";
import { safeRevalidatePaths } from "@/lib/revalidate-safe";
import { reportServerError } from "@/lib/server-error-report";
import { updateSupplierAddressSchema } from "@/lib/validations/schemas";
import { NextResponse } from "next/server";
import { z } from "zod";

type RouteParams = { params: Promise<{ id: string }> };

// Handler HTTP PUT untuk memperbarui alamat penjemputan kebun milik supplier
export const PUT = withApiGuard(
  async (request: Request, { params }: RouteParams) => {
    try {
      const { userId } = await requireAuth(request, ["SUPPLIER"]);
      const { id } = await params;

      const existingAddress = await prisma.address.findUnique({
        where: { id },
      });

      if (!existingAddress) {
        return NextResponse.json(
          { success: false, message: "Alamat tidak ditemukan" },
          { status: 404 },
        );
      }

      if (existingAddress.userId !== userId) {
        return NextResponse.json(
          {
            success: false,
            message: "Forbidden: Alamat ini bukan milik Anda",
          },
          { status: 403 },
        );
      }

      const body = await request.json();
      const validated = updateSupplierAddressSchema.parse(body);

      const updatedAddress = await prisma.$transaction(async (tx) => {
        let nextIsDefault =
          validated.isDefault !== undefined
            ? validated.isDefault
            : existingAddress.isDefault;

        if (validated.isDefault === true) {
          await tx.address.updateMany({
            where: { userId, id: { not: id }, isDefault: true },
            data: { isDefault: false },
          });
          nextIsDefault = true;
        } else if (
          validated.isDefault === false &&
          existingAddress.isDefault
        ) {
          // Pastikan selalu ada minimal satu alamat utama yang aktif
          const fallbackDefault = await tx.address.findFirst({
            where: { userId, id: { not: id } },
            orderBy: { createdAt: "desc" },
          });
          if (fallbackDefault) {
            await tx.address.update({
              where: { id: fallbackDefault.id, userId },
              data: { isDefault: true },
            });
            nextIsDefault = false;
          } else {
            nextIsDefault = true;
          }
        }

        return tx.address.update({
          where: { id, userId },
          data: {
            label: validated.label ?? existingAddress.label,
            recipientName:
              validated.recipientName ?? existingAddress.recipientName,
            phone: validated.phone ?? existingAddress.phone,
            fullAddress: validated.fullAddress ?? existingAddress.fullAddress,
            city: validated.city ?? existingAddress.city,
            province: validated.province ?? existingAddress.province,
            postalCode: validated.postalCode ?? existingAddress.postalCode,
            latitude:
              validated.latitude !== undefined
                ? validated.latitude
                : existingAddress.latitude,
            longitude:
              validated.longitude !== undefined
                ? validated.longitude
                : existingAddress.longitude,
            isDefault: nextIsDefault,
          },
        });
      });

      safeRevalidatePaths([
        "/supplier/dashboard",
        "/supplier/shipments",
        "/supplier/settings",
      ]);

      return NextResponse.json({
        success: true,
        message: "Alamat penjemputan kebun berhasil diperbarui",
        data: { address: updatedAddress },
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
      reportServerError("[PUT /api/supplier/addresses/[id] error]:", error);
      return NextResponse.json(
        { success: false, message: "Gagal memperbarui alamat kebun" },
        { status: 500 },
      );
    }
  },
  { entity: "Address" },
);

// Handler HTTP DELETE untuk menghapus alamat penjemputan kebun milik supplier
export const DELETE = withApiGuard(
  async (request: Request, { params }: RouteParams) => {
    try {
      const { userId } = await requireAuth(request, ["SUPPLIER"]);
      const { id } = await params;

      const existingAddress = await prisma.address.findUnique({
        where: { id },
      });

      if (!existingAddress) {
        return NextResponse.json(
          { success: false, message: "Alamat tidak ditemukan" },
          { status: 404 },
        );
      }

      if (existingAddress.userId !== userId) {
        return NextResponse.json(
          {
            success: false,
            message: "Forbidden: Alamat ini bukan milik Anda",
          },
          { status: 403 },
        );
      }

      const linkedOrders = await prisma.order.count({
        where: { addressId: id },
      });
      if (linkedOrders > 0) {
        return NextResponse.json(
          {
            success: false,
            message: "Alamat sudah dipakai oleh pesanan dan tidak dapat dihapus.",
          },
          { status: 400 },
        );
      }

      const totalAddresses = await prisma.address.count({ where: { userId } });
      if (totalAddresses <= 1) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Tidak dapat menghapus alamat terakhir. Tambahkan alamat penjemputan baru terlebih dahulu.",
          },
          { status: 400 },
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.address.delete({ where: { id, userId } });

        if (existingAddress.isDefault) {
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
        }
      });

      safeRevalidatePaths([
        "/supplier/dashboard",
        "/supplier/shipments",
        "/supplier/settings",
      ]);

      return NextResponse.json({
        success: true,
        message: "Alamat penjemputan kebun berhasil dihapus",
      });
    } catch (error) {
      if (error instanceof Response || error instanceof NextResponse) {
        return error;
      }
      reportServerError("[DELETE /api/supplier/addresses/[id] error]:", error);
      return NextResponse.json(
        { success: false, message: "Gagal menghapus alamat kebun" },
        { status: 500 },
      );
    }
  },
  { entity: "Address" },
);
