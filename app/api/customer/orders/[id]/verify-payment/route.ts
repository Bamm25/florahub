import { createAuditLog } from "@/lib/auditLog";
import { MIDTRANS_API_HOST, MIDTRANS_TIMEOUT_MS } from "@/lib/config/domain";
import { releaseCouponUsageInTx } from "@/lib/coupons";
import { requireAuth } from "@/lib/middleware/requireAuth";
import { withApiGuard } from "@/lib/middleware/withApiGuard";
import prisma from "@/lib/prisma";
import { reportServerError } from "@/lib/server-error-report";
import { NextResponse } from "next/server";

type MidtransStatusResponse = {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  order_id?: string;
  gross_amount?: string;
  payment_type?: string;
  transaction_status?: string;
  fraud_status?: string;
};

const PAID_OR_FURTHER_STATUSES = new Set([
  "PAID",
  "PROCESSING",
  "READY_TO_SHIP",
  "SHIPPED",
  "DELIVERED",
]);

function isMatchingOrderReference(
  midtransOrderId: string | undefined,
  midtransTransactionId: string | undefined,
  queryId: string,
  orderNumber: string,
): boolean {
  if (midtransTransactionId && midtransTransactionId === queryId) {
    return true;
  }
  if (!midtransOrderId) {
    return false;
  }
  if (midtransOrderId === queryId || midtransOrderId === orderNumber) {
    return true;
  }
  const normalizedBase = midtransOrderId.replace(/-R[a-z0-9]+$/i, "");
  return normalizedBase === orderNumber;
}

// Handler HTTP POST untuk memverifikasi status pembayaran pesanan B2C langsung ke server pembayaran
export const POST = withApiGuard(
  async (
    request: Request,
    { params }: { params: Promise<{ id: string }> },
  ) => {
    try {
      const { userId } = await requireAuth(request, ["CUSTOMER"]);
      const { id } = await params;

      if (!id) {
        return NextResponse.json(
          { success: false, message: "Order ID tidak ditemukan" },
          { status: 400 },
        );
      }

      const order = await prisma.order.findUnique({
        where: { id },
        include: {
          payment: true,
          items: {
            select: { productId: true, quantity: true },
          },
        },
      });

      if (!order) {
        return NextResponse.json(
          { success: false, message: "Order tidak ditemukan" },
          { status: 404 },
        );
      }

      if (order.userId !== userId) {
        return NextResponse.json(
          { success: false, message: "Forbidden: Order ini bukan milik Anda" },
          { status: 403 },
        );
      }

      // Kembalikan respons idempoten jika status pesanan bukan lagi PENDING
      if (order.status !== "PENDING") {
        const verified = PAID_OR_FURTHER_STATUSES.has(order.status);
        return NextResponse.json({
          success: true,
          message: verified
            ? "Pembayaran pesanan sudah terverifikasi"
            : "Status pesanan telah diperbarui",
          data: {
            verified,
            orderStatus: order.status,
            paymentStatus: order.payment?.status ?? null,
          },
        });
      }

      const serverKey = process.env.MIDTRANS_SERVER_KEY;
      if (!serverKey) {
        return NextResponse.json(
          {
            success: false,
            message: "Konfigurasi pembayaran belum tersedia",
          },
          { status: 503 },
        );
      }

      const queryId = order.payment?.transactionId?.trim() || order.orderNumber;
      if (!/^[\w-]{1,100}$/.test(queryId)) {
        return NextResponse.json(
          {
            success: false,
            message: "Referensi transaksi pembayaran tidak valid",
          },
          { status: 400 },
        );
      }

      const statusResponse = await fetch(
        `https://${MIDTRANS_API_HOST}/v2/${encodeURIComponent(queryId)}/status`,
        {
          headers: {
            Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(MIDTRANS_TIMEOUT_MS),
        },
      );

      // Transaksi belum dibuat di penyedia pembayaran (pembeli belum memilih metode bayar)
      if (statusResponse.status === 404) {
        return NextResponse.json({
          success: true,
          message: "Pembayaran masih menunggu konfirmasi",
          data: {
            verified: false,
            orderStatus: order.status,
            paymentStatus: order.payment?.status ?? "PENDING",
            transactionStatus: "pending",
          },
        });
      }

      if (!statusResponse.ok) {
        return NextResponse.json(
          {
            success: false,
            message: "Tidak dapat memeriksa status pembayaran saat ini",
          },
          { status: 502 },
        );
      }

      const midtransData =
        (await statusResponse.json()) as MidtransStatusResponse;

      if (midtransData.status_code === "404") {
        return NextResponse.json({
          success: true,
          message: "Pembayaran masih menunggu konfirmasi",
          data: {
            verified: false,
            orderStatus: order.status,
            paymentStatus: order.payment?.status ?? "PENDING",
            transactionStatus: "pending",
          },
        });
      }

      if (
        !isMatchingOrderReference(
          midtransData.order_id,
          midtransData.transaction_id,
          queryId,
          order.orderNumber,
        )
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Referensi pembayaran tidak cocok dengan pesanan",
          },
          { status: 409 },
        );
      }

      const receivedGross = Math.round(
        parseFloat(String(midtransData.gross_amount ?? "")),
      );
      if (
        !Number.isFinite(receivedGross) ||
        receivedGross !== order.totalAmount
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Nominal pembayaran tidak sesuai dengan total pesanan",
          },
          { status: 409 },
        );
      }

      const transactionStatus = midtransData.transaction_status;
      const isSettled =
        transactionStatus === "settlement" ||
        (transactionStatus === "capture" &&
          midtransData.fraud_status === "accept");

      if (isSettled) {
        const now = new Date();
        const resolvedMethod =
          midtransData.payment_type || order.payment?.method || "midtrans";
        const resolvedTransactionId =
          midtransData.transaction_id ||
          order.payment?.transactionId ||
          queryId;

        const transitionResult = await prisma.$transaction(async (tx) => {
          const updateResult = await tx.order.updateMany({
            where: {
              id: order.id,
              status: "PENDING",
            },
            data: {
              status: "PAID",
            },
          });

          if (updateResult.count === 0) {
            return { shouldNotify: false };
          }

          if (order.payment) {
            await tx.payment.update({
              where: { orderId: order.id },
              data: {
                status: "PAID",
                method: resolvedMethod,
                transactionId: resolvedTransactionId,
                paidAt: now,
              },
            });
          }

          return { shouldNotify: true };
        });

        if (transitionResult.shouldNotify) {
          await createAuditLog({
            userId: order.userId,
            action: "PAYMENT",
            entity: "Payment",
            entityId: order.payment?.id ?? order.id,
            oldValue: { status: "PENDING", orderNumber: order.orderNumber },
            newValue: {
              status: "PAID",
              orderId: order.id,
              orderNumber: order.orderNumber,
              amount: order.totalAmount,
              method: resolvedMethod,
              source: "verify-payment",
            },
            ipAddress: request.headers.get("x-forwarded-for") ?? undefined,
            userAgent: request.headers.get("user-agent") ?? undefined,
          });

          const floristMap = await prisma.product.findMany({
            where: {
              id: { in: order.items.map((item) => item.productId) },
            },
            select: { floristId: true },
            distinct: ["floristId"],
          });
          const uniqueFloristIds = floristMap.map((p) => p.floristId);
          if (uniqueFloristIds.length > 0) {
            await prisma.notification.createMany({
              data: uniqueFloristIds.map((floristId) => ({
                userId: floristId,
                title: "Pembayaran Diterima!",
                message: `Order #${order.orderNumber} telah dibayar. Segera proses dan kirimkan pesanan.`,
                type: "PAYMENT_SUCCESS" as const,
                link: "/florist/orders",
                isRead: false,
              })),
            });
          }

          await prisma.notification.create({
            data: {
              userId: order.userId,
              title: "Pembayaran Berhasil!",
              message: `Pembayaran untuk order #${order.orderNumber} telah berhasil dikonfirmasi. Pesanan Anda sedang diproses.`,
              type: "PAYMENT_SUCCESS",
              link: `/orders/${order.id}`,
              isRead: false,
            },
          });

          return NextResponse.json({
            success: true,
            message: "Pembayaran berhasil diverifikasi",
            data: {
              verified: true,
              orderStatus: "PAID",
              paymentStatus: "PAID",
              transactionStatus,
            },
          });
        }

        // Pesanan sudah ditransisikan oleh proses konkuren (mis. webhook)
        const latestOrder = await prisma.order.findUnique({
          where: { id: order.id },
          select: {
            status: true,
            payment: { select: { status: true } },
          },
        });
        const latestStatus = latestOrder?.status ?? order.status;
        const verified = PAID_OR_FURTHER_STATUSES.has(latestStatus);
        return NextResponse.json({
          success: true,
          message: verified
            ? "Pembayaran pesanan sudah terverifikasi"
            : "Status pesanan telah diperbarui",
          data: {
            verified,
            orderStatus: latestStatus,
            paymentStatus:
              latestOrder?.payment?.status ?? order.payment?.status ?? null,
            transactionStatus,
          },
        });
      }

      if (
        transactionStatus === "deny" ||
        transactionStatus === "expire" ||
        transactionStatus === "cancel"
      ) {
        const cancelledByVerify = await prisma.$transaction(async (tx) => {
          await tx.payment.updateMany({
            where: { orderId: order.id, status: "PENDING" },
            data: { status: "FAILED" },
          });

          const updateResult = await tx.order.updateMany({
            where: {
              id: order.id,
              status: "PENDING",
            },
            data: {
              status: "CANCELLED",
              cancelReason: `Payment ${transactionStatus}`,
            },
          });

          if (updateResult.count > 0) {
            await Promise.all(
              order.items.map((item) =>
                tx.product.update({
                  where: { id: item.productId },
                  data: { stock: { increment: item.quantity } },
                }),
              ),
            );
            await releaseCouponUsageInTx(tx, order.id);
            return true;
          }
          return false;
        });

        if (cancelledByVerify) {
          await createAuditLog({
            userId: order.userId,
            action: "PAYMENT",
            entity: "Payment",
            entityId: order.payment?.id ?? order.id,
            oldValue: { status: "PENDING", orderNumber: order.orderNumber },
            newValue: {
              status: "FAILED",
              orderId: order.id,
              orderNumber: order.orderNumber,
              reason: transactionStatus,
              source: "verify-payment",
            },
            ipAddress: request.headers.get("x-forwarded-for") ?? undefined,
            userAgent: request.headers.get("user-agent") ?? undefined,
          });
        }

        const latestOrder = await prisma.order.findUnique({
          where: { id: order.id },
          select: {
            status: true,
            payment: { select: { status: true } },
          },
        });

        return NextResponse.json({
          success: true,
          message: "Pembayaran tidak berhasil atau kedaluwarsa",
          data: {
            verified: false,
            orderStatus: latestOrder?.status ?? "CANCELLED",
            paymentStatus: latestOrder?.payment?.status ?? "FAILED",
            transactionStatus,
          },
        });
      }

      // Status masih pending / authorize / belum final
      return NextResponse.json({
        success: true,
        message: "Pembayaran masih menunggu konfirmasi",
        data: {
          verified: false,
          orderStatus: order.status,
          paymentStatus: order.payment?.status ?? "PENDING",
          transactionStatus: transactionStatus ?? "pending",
        },
      });
    } catch (error) {
      if (error instanceof NextResponse) {
        return error;
      }
      reportServerError("[VERIFY CUSTOMER PAYMENT ERROR]", error);
      return NextResponse.json(
        {
          success: false,
          message: "Tidak dapat memeriksa status pembayaran saat ini",
        },
        { status: 502 },
      );
    }
  },
  { entity: "Payment", skipSuccessAudit: true },
);
