import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import { harvestDayEndWib } from "@/lib/supply-chain/midtrans-payments";
import { COMMITTED_PREORDER_STATUSES } from "@/lib/supply-chain/harvest-schedule";
import { NextResponse } from "next/server";
import { updateHarvestAnnouncementSchema } from "@/lib/validations/schemas";
import { safeRevalidatePaths } from "@/lib/revalidate-safe";
import { z } from "zod";
import { annotateAudit, withApiGuard } from "@/lib/middleware/withApiGuard";

// Tipe parameter rute URL
type RouteParams = {
  params: Promise<{ id: string }>;
};

// Handler HTTP GET terautentikasi untuk detail pengumuman panen dengan scoping pre-order per peran
export const GET = withApiGuard(async (request: Request, { params }: RouteParams) => {
  try {
    const { userId, userRole } = await requireAuth(request, [
      "SUPPLIER",
      "FLORIST",
      "ADMIN",
    ]);
    const { id: announcementId } = await params;

    const baseAnnouncement = await prisma.harvestAnnouncement.findUnique({
      where: { id: announcementId },
      include: {
        supplier: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!baseAnnouncement) {
      return NextResponse.json(
        {
          success: false,
          message: "Pengumuman panen tidak ditemukan",
        },
        { status: 404 },
      );
    }

    const canSeeAllPreOrders =
      userRole === "ADMIN" ||
      (userRole === "SUPPLIER" && baseAnnouncement.supplierId === userId);

    const preOrdersRaw = canSeeAllPreOrders
      ? await prisma.harvestPreOrder.findMany({
          where: { announcementId },
          include: {
            florist: {
              select: {
                id: true,
                name: true,
                floristProfile: {
                  select: {
                    shopName: true,
                  },
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        })
      : userRole === "FLORIST"
        ? await prisma.harvestPreOrder.findMany({
            where: { announcementId, floristId: userId },
            include: {
              florist: {
                select: {
                  id: true,
                  name: true,
                  floristProfile: {
                    select: {
                      shopName: true,
                    },
                  },
                },
              },
            },
            orderBy: { createdAt: "desc" },
          })
        : [];

    const preOrders = preOrdersRaw.map((po) => ({
      ...po,
      florist: {
        id: po.florist.id,
        name: po.florist.floristProfile?.shopName || po.florist.name,
      },
    }));

    return NextResponse.json({
      success: true,
      message: "Detail pengumuman panen berhasil diambil",
      data: {
        announcement: {
          ...baseAnnouncement,
          preOrders,
        },
      },
    });
  } catch (error) {
    // Tangani error otorisasi atau internal server error
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 },
    );
  }
}, { entity: "HarvestAnnouncement" });

// Handler HTTP PUT untuk memperbarui data pengumuman panen
export const PUT = withApiGuard(async (request: Request, { params }: RouteParams) => {
  try {
    // Autentikasi dan verifikasi hak akses supplier
    const { userId } = await requireAuth(request, ["SUPPLIER"]);
    // Ambil parameter ID pengumuman dari URL
    const { id: announcementId } = await params;
    // Cari data pengumuman panen eksisting di database
    const existingAnnouncement = await prisma.harvestAnnouncement.findUnique({
      where: { id: announcementId },
    });

    // Validasi keberadaan data pengumuman panen
    if (!existingAnnouncement) {
      return NextResponse.json(
        {
          success: false,
          message: "Pengumuman panen tidak ditemukan",
        },
        { status: 404 },
      );
    }

    // Validasi hak kepemilikan pengumuman panen oleh supplier
    if (existingAnnouncement.supplierId !== userId) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Forbidden: Anda tidak memiliki akses untuk mengubah pengumuman panen milik supplier lain",
        },
        { status: 403 },
      );
    }

    // Parsing dan validasi request body menggunakan skema Zod
    const body = await request.json();
    const validated = updateHarvestAnnouncementSchema.parse(body);
    const {
      flowerName,
      variety,
      estimatedQuantity,
      pricePerUnit,
      harvestDate,
      description,
      location,
      image,
      isActive,
    } = validated;

    // Konversi format tanggal panen jika disertakan
    let parsedHarvestDate = existingAnnouncement.harvestDate;
    if (harvestDate !== undefined) {
      parsedHarvestDate = new Date(harvestDate);
    }

    if (
      harvestDate !== undefined &&
      harvestDayEndWib(parsedHarvestDate).getTime() <=
        Date.now() + 3 * 24 * 60 * 60 * 1000
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Jadwal panen harus lebih dari 3 hari ke depan agar DP dapat dibayar tepat waktu.",
        },
        { status: 400 },
      );
    }

    // Harga terkunci setelah ada pre-order; tanggal panen hanya terkunci jika sudah ada
    // pre-order terkonfirmasi/dibayar agar supplier masih bisa memundurkan tanggal saat hanya ada PENDING.
    if (existingAnnouncement.transferredAt && isActive === true) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Jadwal panen yang sisa stoknya sudah dipindahkan ke stok biasa tidak dapat diaktifkan kembali.",
        },
        { status: 409 },
      );
    }

    const priceChanged =
      pricePerUnit !== undefined &&
      Math.round(pricePerUnit) !== existingAnnouncement.pricePerUnit;
    const harvestDateChanged =
      harvestDate !== undefined &&
      parsedHarvestDate.getTime() !==
        existingAnnouncement.harvestDate.getTime();

    if (priceChanged) {
      const relatedOrders = await prisma.harvestPreOrder.count({
        where: { announcementId },
      });
      if (relatedOrders > 0) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Harga per tangkai tidak dapat diubah setelah ada pre-order.",
          },
          { status: 409 },
        );
      }
    }

    if (harvestDateChanged) {
      const [committedOrders, pendingOrders] = await Promise.all([
        prisma.harvestPreOrder.count({
          where: {
            announcementId,
            status: { in: [...COMMITTED_PREORDER_STATUSES] },
          },
        }),
        prisma.harvestPreOrder.count({
          where: {
            announcementId,
            status: "PENDING",
          },
        }),
      ]);

      if (committedOrders > 0) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Tanggal panen tidak dapat diubah setelah ada pre-order yang dikonfirmasi atau dibayar.",
          },
          { status: 409 },
        );
      }

      if (
        pendingOrders > 0 &&
        parsedHarvestDate.getTime() < existingAnnouncement.harvestDate.getTime()
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Tanggal panen hanya dapat dimundurkan saat masih ada pre-order menunggu.",
          },
          { status: 409 },
        );
      }
    }

    // Total kapasitas tidak boleh diturunkan di bawah alokasi pesanan aktif.
    if (estimatedQuantity !== undefined) {
      const reserved = await prisma.harvestPreOrder.aggregate({
        where: {
          announcementId,
          status: {
            in: [
              "PENDING",
              "CONFIRMED",
              "DEPOSIT_PAID",
              "PAID",
              "SHIPPED",
              "DELIVERED",
            ],
          },
        },
        _sum: { quantity: true },
      });
      if (estimatedQuantity < (reserved._sum.quantity ?? 0)) {
        return NextResponse.json(
          {
            success: false,
            message: `Kapasitas tidak boleh kurang dari ${reserved._sum.quantity ?? 0} tangkai yang sudah dialokasikan.`,
          },
          { status: 409 },
        );
      }
    }

    // Kunci baris pengumuman sebelum membaca kuota dan mengubahnya.
    // Lock yang sama digunakan saat florist mengajukan pesanan.
    const updatedAnnouncement = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "HarvestAnnouncement" WHERE id = ${announcementId} FOR UPDATE`;
      const latest = await tx.harvestAnnouncement.findUnique({
        where: { id: announcementId },
      });
      if (!latest || latest.supplierId !== userId) return null;
      if (latest.transferredAt && isActive === true) return null;
      if (
        pricePerUnit !== undefined &&
        Math.round(pricePerUnit) !== latest.pricePerUnit
      ) {
        const totalOrders = await tx.harvestPreOrder.count({
          where: { announcementId },
        });
        if (totalOrders > 0) return null;
      }
      if (
        harvestDate !== undefined &&
        parsedHarvestDate.getTime() !== latest.harvestDate.getTime()
      ) {
        const [committedOrders, pendingOrders] = await Promise.all([
          tx.harvestPreOrder.count({
            where: {
              announcementId,
              status: { in: [...COMMITTED_PREORDER_STATUSES] },
            },
          }),
          tx.harvestPreOrder.count({
            where: {
              announcementId,
              status: "PENDING",
            },
          }),
        ]);
        if (committedOrders > 0) return null;
        if (
          pendingOrders > 0 &&
          parsedHarvestDate.getTime() < latest.harvestDate.getTime()
        ) {
          return null;
        }
      }
      if (estimatedQuantity !== undefined) {
        const active = await tx.harvestPreOrder.aggregate({
          where: {
            announcementId,
            status: {
              in: [
                "PENDING",
                "CONFIRMED",
                "DEPOSIT_PAID",
                "PAID",
                "SHIPPED",
                "DELIVERED",
              ],
            },
          },
          _sum: { quantity: true },
        });
        if (estimatedQuantity < (active._sum.quantity ?? 0)) return null;
      }
      return tx.harvestAnnouncement.update({
        where: { id: announcementId },
        data: {
          flowerName:
            flowerName !== undefined
              ? flowerName.trim()
              : existingAnnouncement.flowerName,
          variety:
            variety !== undefined
              ? variety
                ? variety.trim()
                : null
              : existingAnnouncement.variety,
          estimatedQuantity:
            estimatedQuantity !== undefined
              ? Math.round(estimatedQuantity)
              : existingAnnouncement.estimatedQuantity,
          pricePerUnit:
            pricePerUnit !== undefined
              ? Math.round(pricePerUnit)
              : existingAnnouncement.pricePerUnit,
          harvestDate: parsedHarvestDate,
          description:
            description !== undefined
              ? description
                ? description.trim()
                : null
              : existingAnnouncement.description,
          location:
            location !== undefined
              ? location
                ? location.trim()
                : null
              : existingAnnouncement.location,
          image:
            image !== undefined
              ? image
                ? image.trim()
                : null
              : existingAnnouncement.image,
          isActive:
            isActive !== undefined
              ? Boolean(isActive)
              : existingAnnouncement.isActive,
        },
      });
    });
    if (!updatedAnnouncement) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Pengumuman berubah atau kapasitas sedang dipesan. Muat ulang lalu coba lagi.",
        },
        { status: 409 },
      );
    }

    // Kembalikan respon sukses pembaruan pengumuman panen
    safeRevalidatePaths([
      "/supplier/dashboard",
      "/supplier/harvest-announcements",
      "/florist/harvest-plans",
    ]);
    return NextResponse.json({
      success: true,
      message: "Pengumuman panen berhasil diperbarui",
      data: {
        announcement: updatedAnnouncement,
      },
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
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 },
    );
  }
}, { entity: "HarvestAnnouncement" });

// Handler HTTP DELETE untuk menghapus data pengumuman panen
export const DELETE = withApiGuard(async (request: Request, { params }: RouteParams) => {
  try {
    // Autentikasi dan verifikasi hak akses supplier atau admin
    const { userId } = await requireAuth(request, ["SUPPLIER"]);
    // Ambil parameter ID pengumuman dari URL
    const { id: announcementId } = await params;
    // Cari data pengumuman panen eksisting di database
    const existingAnnouncement = await prisma.harvestAnnouncement.findUnique({
      where: { id: announcementId },
    });

    // Validasi keberadaan data pengumuman panen
    if (!existingAnnouncement) {
      return NextResponse.json(
        {
          success: false,
          message: "Pengumuman panen tidak ditemukan",
        },
        { status: 404 },
      );
    }

    // Validasi hak kepemilikan pengumuman panen oleh supplier
    if (existingAnnouncement.supplierId !== userId) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Forbidden: Anda tidak memiliki akses untuk mengubah pengumuman panen milik supplier lain",
        },
        { status: 403 },
      );
    }

    const relatedOrders = await prisma.harvestPreOrder.count({
      where: { announcementId },
    });
    if (relatedOrders > 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Pengumuman dengan pre-order tidak dapat dihapus karena riwayat transaksi harus tetap tercatat. Nonaktifkan pengumuman sebagai gantinya.",
        },
        { status: 409 },
      );
    }

    // Hapus hanya pengumuman yang belum pernah dipesan
    await prisma.harvestAnnouncement.delete({
      where: { id: announcementId },
    });

    // Kembalikan respon sukses penghapusan pengumuman panen dengan anotasi audit untuk withApiGuard
    safeRevalidatePaths([
      "/supplier/dashboard",
      "/supplier/harvest-announcements",
      "/florist/harvest-plans",
    ]);
    return annotateAudit(
      NextResponse.json({
        success: true,
        message: "Pengumuman panen berhasil dihapus",
      }),
      {
        action: "DELETE",
        entityId: announcementId,
        userId,
        actorRole: "SUPPLIER",
        oldValue: {
          flowerName: existingAnnouncement.flowerName,
          estimatedQuantity: existingAnnouncement.estimatedQuantity,
        },
      },
    );
  } catch (error) {
    // Tangani error otorisasi atau internal server error
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 },
    );
  }
}, { entity: "HarvestAnnouncement" });
