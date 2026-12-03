import { requireAuth } from "@/lib/middleware/requireAuth";
import { parsePaginationParams } from "@/lib/config/domain";
import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP GET untuk mengambil daftar notifikasi pengguna
export const GET = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi pengguna
    const { userId } = await requireAuth(request);
    // Ambil parameter paginasi dan filter dari query string
    const { searchParams } = new URL(request.url);
    const unreadOnly = searchParams.get("unreadOnly");
    const { page, limit, skip } = parsePaginationParams(searchParams, 20, 100);
    // Susun filter query notifikasi
    const whereClause: Prisma.NotificationWhereInput = {
      userId,
    };

    if (unreadOnly === "true") {
      whereClause.isRead = false;
    }

    // Ambil daftar notifikasi, total notifikasi, dan jumlah notifikasi belum dibaca
    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: whereClause,
        skip,
        take: limit,
        orderBy: {
          createdAt: "desc",
        },
      }),
      prisma.notification.count({
        where: whereClause,
      }),
      prisma.notification.count({
        where: {
          userId,
          isRead: false,
        },
      }),
    ]);

    // Kembalikan respon sukses beserta data paginasi
    return NextResponse.json({
      success: true,
      message: "Notifikasi berhasil diambil",
      data: {
        notifications,
        unreadCount,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNext: page * limit < total,
          hasPrev: page > 1,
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
}, { entity: "Notification" });

// Handler HTTP PATCH untuk menandai semua notifikasi pengguna sebagai telah dibaca
export const PATCH = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi pengguna
    const { userId } = await requireAuth(request);
    // Perbarui status semua notifikasi yang belum dibaca
    const updateResult = await prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
      },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });
    // Kembalikan respon sukses pembaruan status notifikasi
    return NextResponse.json({
      success: true,
      message: "Semua notifikasi berhasil ditandai sebagai telah dibaca",
      data: {
        updatedCount: updateResult.count,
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
}, { entity: "Notification" });
