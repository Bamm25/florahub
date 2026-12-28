import { requireAuth } from "@/lib/middleware/requireAuth";
import { parsePaginationParams } from "@/lib/config/domain";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP GET untuk mengambil riwayat pesanan pelanggan dengan filter status dan paginasi
export const GET = withApiGuard(async (request: Request) => {
  try {
    // Validasi sesi pengguna dan ambil ID pelanggan
    const { userId } = await requireAuth(request, ["CUSTOMER"]);
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const search = searchParams.get("search")?.trim() || "";
    const { page, limit, skip } = parsePaginationParams(searchParams, 20, 100);

    const validStatuses = [
      "PENDING",
      "PAID",
      "PROCESSING",
      "READY_TO_SHIP",
      "SHIPPED",
      "DELIVERED",
      "CANCELLED",
    ];

    // Validasi nilai parameter status pesanan
    if (status && !validStatuses.includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status order tidak valid",
        },
        { status: 400 },
      );
    }

    // Bangun klausa filter pencarian pesanan berdasarkan status, kata kunci, dan ID pelanggan
    const whereClause: Prisma.OrderWhereInput = {
      userId: userId,
    };

    if (status && validStatuses.includes(status)) {
      whereClause.status = status as Prisma.EnumOrderStatusFilter;
    }

    if (search) {
      whereClause.AND = [
        {
          OR: [
            { orderNumber: { contains: search, mode: "insensitive" } },
            {
              items: {
                some: {
                  product: {
                    name: { contains: search, mode: "insensitive" },
                  },
                },
              },
            },
            {
              items: {
                some: {
                  product: {
                    florist: {
                      floristProfile: {
                        shopName: { contains: search, mode: "insensitive" },
                      },
                    },
                  },
                },
              },
            },
            {
              items: {
                some: {
                  product: {
                    florist: {
                      name: { contains: search, mode: "insensitive" },
                    },
                  },
                },
              },
            },
          ],
        },
      ];
    }

    // Ambil daftar pesanan beserta rincian item, pembayaran, dan pengiriman
    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where: whereClause,
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  image: true,
                  florist: {
                    select: {
                      id: true,
                      name: true,
                      floristProfile: {
                        select: {
                          shopName: true,
                          logo: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          payment: {
            select: {
              status: true,
            },
          },
          shipment: {
            select: {
              id: true,
              status: true,
              courier: true,
              trackingNumber: true,
            },
          },
        },
        skip,
        take: limit,
        orderBy: {
          createdAt: "desc",
        },
      }),
      prisma.order.count({
        where: whereClause,
      }),
    ]);

    // Format data ringkasan pesanan untuk konsumsi klien
    const ordersSummary = orders.map((order) => {
      const primaryFlorist = order.items[0]?.product.florist;
      return {
        id: order.id,
        orderNumber: order.orderNumber,
        totalAmount: order.totalAmount,
        status: order.status,
        itemCount: order.items.length,
        createdAt: order.createdAt,
        florist: primaryFlorist
          ? {
              id: primaryFlorist.id,
              shopName: primaryFlorist.floristProfile?.shopName || primaryFlorist.name,
              logo: primaryFlorist.floristProfile?.logo ?? null,
            }
          : null,
        items: order.items.map((item) => ({
          id: item.id,
          quantity: item.quantity,
          product: {
            id: item.product.id,
            name: item.product.name,
            slug: item.product.slug,
            image: item.product.image,
          },
        })),
        payment: {
          status: order.payment?.status,
        },
        shipment: order.shipment
          ? {
              id: order.shipment.id,
              status: order.shipment.status,
              courier: order.shipment.courier,
              trackingNumber: order.shipment.trackingNumber,
            }
          : null,
      };
    });

    // Kirim respons daftar pesanan beserta metadata paginasi
    return NextResponse.json({
      success: true,
      message: "Riwayat order berhasil diambil",
      data: {
        orders: ordersSummary,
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
    // Tangani galat otentikasi dan kegagalan pengambilan data pesanan
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil riwayat order",
      },
      { status: 500 },
    );
  }
}, { entity: "Order" });
