import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import { reportServerError } from "@/lib/server-error-report";
import { maskEmail, maskPhone } from "@/lib/utils/masking";
import { adminOrderQuerySchema } from "@/lib/validations/schemas";
import type { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Pemetaan label metode pembayaran agar ramah dibaca tanpa membocorkan nama vendor internal
const PAYMENT_METHOD_LABELS: Record<string, string> = {
  midtrans: "Pembayaran Online",
  midtrans_snap: "Pembayaran Online",
  bank_transfer: "Transfer Bank",
  echannel: "Transfer Bank",
  bca_va: "Transfer Bank",
  bni_va: "Transfer Bank",
  bri_va: "Transfer Bank",
  permata_va: "Transfer Bank",
  qris: "QRIS",
  gopay: "GoPay",
  shopeepay: "ShopeePay",
  credit_card: "Kartu Kredit",
  cstore: "Gerai Retail",
  free: "Gratis (Kupon)",
};

function formatPaymentMethodLabel(method: string): string {
  const normalized = method.trim().toLowerCase();
  if (!normalized) return "Pembayaran Online";
  if (PAYMENT_METHOD_LABELS[normalized]) {
    return PAYMENT_METHOD_LABELS[normalized];
  }
  const cleaned = normalized
    .replace(/midtrans/gi, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Pembayaran Online";
  return cleaned
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// Evaluasi konsistensi antara status pesanan, status pembayaran, dan resi pengiriman
function evaluateB2CAnomaly(order: {
  status: OrderStatus;
  payment: { status: PaymentStatus } | null;
  shipment: { trackingNumber: string | null; biteshipOrderId: string | null } | null;
}): { hasAnomaly: boolean; anomalyNote: string | null } {
  const advancedPaidStatuses: OrderStatus[] = [
    "PAID",
    "PROCESSING",
    "READY_TO_SHIP",
    "SHIPPED",
    "DELIVERED",
  ];
  const shippingStatuses: OrderStatus[] = ["SHIPPED", "DELIVERED"];

  if (order.payment?.status === "PAID" && order.status === "PENDING") {
    return {
      hasAnomaly: true,
      anomalyNote: "Pembayaran sudah PAID tetapi status pesanan masih PENDING",
    };
  }

  if (
    advancedPaidStatuses.includes(order.status) &&
    order.payment?.status !== "PAID"
  ) {
    return {
      hasAnomaly: true,
      anomalyNote: "Status pesanan maju tanpa status pembayaran PAID",
    };
  }

  if (
    shippingStatuses.includes(order.status) &&
    !order.shipment?.trackingNumber &&
    !order.shipment?.biteshipOrderId
  ) {
    return {
      hasAnomaly: true,
      anomalyNote: "Pesanan berstatus dikirim tanpa nomor resi atau ID kurir",
    };
  }

  return { hasAnomaly: false, anomalyNote: null };
}

// Handler HTTP GET read-only untuk monitoring pesanan B2C lintas role oleh admin
export const GET = withApiGuard(async (request: Request) => {
  try {
    await requireAuth(request, ["ADMIN"]);

    const { searchParams } = new URL(request.url);
    const rawStatus = searchParams.get("status")?.trim();
    const rawIsPreorder = searchParams.get("isPreorder")?.trim();
    const rawAnomalyOnly = searchParams.get("anomalyOnly")?.trim();
    const rawSearch = searchParams.get("search")?.trim();

    const parsed = adminOrderQuerySchema.safeParse({
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      status: rawStatus || undefined,
      isPreorder: rawIsPreorder || undefined,
      anomalyOnly: rawAnomalyOnly || undefined,
      search: rawSearch || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Filter pesanan tidak valid",
        },
        { status: 400 },
      );
    }

    const { page, limit, status, isPreorder, anomalyOnly, search } = parsed.data;
    const skip = (page - 1) * limit;

    const anomalyWhereClause: Prisma.OrderWhereInput = {
      OR: [
        {
          status: "PENDING",
          payment: { is: { status: "PAID" } },
        },
        {
          status: {
            in: ["PAID", "PROCESSING", "READY_TO_SHIP", "SHIPPED", "DELIVERED"],
          },
          OR: [
            { payment: { is: null } },
            { payment: { is: { status: { not: "PAID" } } } },
          ],
        },
        {
          status: { in: ["SHIPPED", "DELIVERED"] },
          OR: [
            { shipment: { is: null } },
            {
              shipment: {
                is: {
                  AND: [
                    { OR: [{ trackingNumber: null }, { trackingNumber: "" }] },
                    { OR: [{ biteshipOrderId: null }, { biteshipOrderId: "" }] },
                  ],
                },
              },
            },
          ],
        },
      ],
    };

    const baseWhereClause: Prisma.OrderWhereInput = {
      ...(status ? { status } : {}),
      ...(isPreorder !== undefined ? { isPreorder } : {}),
      ...(search
        ? {
            OR: [
              { orderNumber: { contains: search, mode: "insensitive" } },
              { user: { name: { contains: search, mode: "insensitive" } } },
              { user: { email: { contains: search, mode: "insensitive" } } },
              {
                items: {
                  some: {
                    product: { name: { contains: search, mode: "insensitive" } },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const whereClause: Prisma.OrderWhereInput = anomalyOnly
      ? { AND: [baseWhereClause, anomalyWhereClause] }
      : baseWhereClause;

    const orderSelect = {
      id: true,
      orderNumber: true,
      status: true,
      isPreorder: true,
      subtotal: true,
      shippingCost: true,
      discount: true,
      totalAmount: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
        },
      },
      address: {
        select: {
          city: true,
          province: true,
        },
      },
      items: {
        select: {
          id: true,
          productId: true,
          quantity: true,
          price: true,
          subtotal: true,
          product: {
            select: {
              name: true,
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
          },
        },
      },
      payment: {
        select: {
          method: true,
          status: true,
          amount: true,
          paidAt: true,
        },
      },
      shipment: {
        select: {
          courier: true,
          service: true,
          status: true,
          trackingNumber: true,
          biteshipOrderId: true,
          shippedAt: true,
          deliveredAt: true,
        },
      },
    } as const;

    const [rows, rawTotal] = anomalyOnly
      ? [
          await prisma.order.findMany({
            where: whereClause,
            select: orderSelect,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          }),
          0,
        ]
      : await Promise.all([
          prisma.order.findMany({
            where: whereClause,
            select: orderSelect,
            skip,
            take: limit,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          }),
          prisma.order.count({ where: whereClause }),
        ]);

    const mappedOrders = rows.map((row) => {
      const reconciliation = evaluateB2CAnomaly({
        status: row.status,
        payment: row.payment ? { status: row.payment.status } : null,
        shipment: row.shipment
          ? {
              trackingNumber: row.shipment.trackingNumber,
              biteshipOrderId: row.shipment.biteshipOrderId,
            }
          : null,
      });

      return {
        id: row.id,
        orderNumber: row.orderNumber,
        status: row.status,
        isPreorder: row.isPreorder,
        subtotal: row.subtotal,
        shippingCost: row.shippingCost,
        discount: row.discount,
        totalAmount: row.totalAmount,
        createdAt: row.createdAt,
        customer: {
          id: row.user.id,
          name: row.user.name,
          maskedEmail: maskEmail(row.user.email),
          maskedPhone: maskPhone(row.user.phone),
        },
        destination: row.address
          ? {
              city: row.address.city,
              province: row.address.province,
            }
          : null,
        items: row.items.map((item) => ({
          id: item.id,
          productId: item.productId,
          productName: item.product.name,
          quantity: item.quantity,
          price: item.price,
          subtotal: item.subtotal,
          floristName:
            item.product.florist.floristProfile?.shopName ||
            item.product.florist.name,
        })),
        payment: row.payment
          ? {
              method: formatPaymentMethodLabel(row.payment.method),
              status: row.payment.status,
              amount: row.payment.amount,
              paidAt: row.payment.paidAt,
            }
          : null,
        shipment: row.shipment
          ? {
              courier: row.shipment.courier,
              service: row.shipment.service,
              status: row.shipment.status,
              trackingNumber: row.shipment.trackingNumber,
              hasBiteshipOrder: Boolean(row.shipment.biteshipOrderId),
              shippedAt: row.shipment.shippedAt,
              deliveredAt: row.shipment.deliveredAt,
            }
          : null,
        reconciliation,
      };
    });

    const filteredOrders = anomalyOnly
      ? mappedOrders.filter((item) => item.reconciliation.hasAnomaly)
      : mappedOrders;
    const total = anomalyOnly ? filteredOrders.length : rawTotal;
    const orders = anomalyOnly
      ? filteredOrders.slice(skip, skip + limit)
      : filteredOrders;

    return NextResponse.json({
      success: true,
      message: "Daftar pesanan berhasil diambil",
      data: {
        orders,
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
    if (error instanceof NextResponse) {
      return error;
    }
    reportServerError("Admin B2C orders fetch failed:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil data pesanan",
      },
      { status: 500 },
    );
  }
}, { entity: "Order" });
