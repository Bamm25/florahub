import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import {
  APP_TIMEZONE,
  buildPaginationMeta,
  parsePaginationParams,
} from "@/lib/config/domain";
import { createHarvestAnnouncementSchema } from "@/lib/validations/schemas";
import { harvestDayEndWib } from "@/lib/supply-chain/midtrans-payments";
import { safeRevalidatePaths } from "@/lib/revalidate-safe";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP GET untuk mengambil daftar pengumuman panen (wajib terautentikasi B2B/Admin)
export const GET = withApiGuard(async (request: Request) => {
  try {
    const { userId, userRole } = await requireAuth(request, [
      "SUPPLIER",
      "FLORIST",
      "ADMIN",
    ]);

    const { searchParams } = new URL(request.url);
    const supplierId = searchParams.get("supplierId");
    const activeOnly = searchParams.get("activeOnly");
    const { page, limit, skip } = parsePaginationParams(searchParams, 20, 100);
    // Susun kondisi filter pengumuman panen
    const whereClause: Prisma.HarvestAnnouncementWhereInput = {};

    if (userRole === "SUPPLIER") {
      whereClause.supplierId = userId;
    } else if (supplierId) {
      whereClause.supplierId = supplierId;
    }

    // Filter hanya pengumuman aktif dengan tanggal panen mendatang jika diminta
    if (activeOnly === "true") {
      whereClause.isActive = true;
      whereClause.harvestDate = {
        gte: new Date(
          new Date().toLocaleDateString("en-CA", { timeZone: APP_TIMEZONE }) +
            "T00:00:00.000Z",
        ),
      };
    }

    // Ambil daftar pengumuman panen dan total data secara paralel
    const [announcements, total] = await Promise.all([
      prisma.harvestAnnouncement.findMany({
        where: whereClause,
        include: {
          supplier: {
            select: {
              id: true,
              name: true,
            },
          },
          _count: {
            select: {
              preOrders: true,
            },
          },
        },
        skip,
        take: limit,
        orderBy: {
          harvestDate: "asc",
        },
      }),
      prisma.harvestAnnouncement.count({
        where: whereClause,
      }),
    ]);

    // Hitung total kuantitas pre-order yang telah dipesan untuk setiap pengumuman
    const reserved = announcements.length
      ? await prisma.harvestPreOrder.groupBy({
          by: ["announcementId"],
          where: {
            announcementId: {
              in: announcements.map((announcement) => announcement.id),
            },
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
        })
      : [];
    // Petakan kuantitas terpesan per ID pengumuman
    const reservedByAnnouncement = new Map(
      reserved.map((row) => [row.announcementId, row._sum.quantity ?? 0]),
    );

    // Kembalikan respon sukses pengumuman panen beserta data paginasi
    return NextResponse.json({
      success: true,
      message: "Daftar pengumuman panen berhasil diambil",
      data: {
        announcements: announcements.map((announcement) => ({
          ...announcement,
          totalReservedQuantity:
            reservedByAnnouncement.get(announcement.id) ?? 0,
        })),
        pagination: buildPaginationMeta(page, limit, total),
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

// Handler HTTP POST untuk membuat pengumuman panen baru oleh supplier
export const POST = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi dan verifikasi hak akses supplier
    const { userId } = await requireAuth(request, ["SUPPLIER"]);

    try {
      // Parsing dan validasi request body menggunakan skema Zod
      const body = await request.json();
      const validatedData = createHarvestAnnouncementSchema.parse(body);
      const {
        flowerName,
        variety,
        estimatedQuantity,
        pricePerUnit,
        harvestDate,
        description,
        location,
        image,
      } = validatedData;

      // Validasi tanggal panen harus berada di masa mendatang
      const parsedHarvestDate = new Date(harvestDate);
      const now = new Date();
      if (parsedHarvestDate < now) {
        return NextResponse.json(
          {
            success: false,
            message: "Tanggal panen tidak boleh di masa lalu",
          },
          { status: 400 },
        );
      }

      if (
        harvestDayEndWib(parsedHarvestDate).getTime() <=
        now.getTime() + 3 * 24 * 60 * 60 * 1000
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Jadwal panen harus lebih dari 3 hari ke depan agar DP memiliki masa bayar 3 hari.",
          },
          { status: 400 },
        );
      }

      // Simpan pengumuman panen baru ke database
      const announcement = await prisma.harvestAnnouncement.create({
        data: {
          supplierId: userId,
          flowerName: flowerName.trim(),
          variety: variety?.trim() || null,
          estimatedQuantity,
          pricePerUnit,
          harvestDate: new Date(harvestDate),
          description: description?.trim() || null,
          location: location?.trim() || null,
          image: image?.trim() || null,
          isActive: true,
        },
        include: {
          supplier: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });

      // Kembalikan respon sukses pembuatan pengumuman panen
      safeRevalidatePaths([
        "/supplier/dashboard",
        "/supplier/harvest-announcements",
        "/florist/harvest-plans",
      ]);
      return NextResponse.json(
        {
          success: true,
          message: "Pengumuman panen berhasil dibuat",
          data: { announcement },
        },
        { status: 201 },
      );
    } catch (error) {
      // Tangani error validasi skema Zod
      if (error instanceof z.ZodError) {
        return NextResponse.json(
          { success: false, message: "Validation error", errors: error.issues },
          { status: 400 },
        );
      }
      throw error;
    }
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
