import { reportServerError } from "@/lib/server-error-report";
import { requireAuth } from "@/lib/middleware/requireAuth";
import { snap } from "@/lib/midtrans";
import prisma from "@/lib/prisma";
import { PREORDER_DEPOSIT_DEADLINE_DAYS } from "@/lib/config/domain";
import {
  B2BShippingError,
  calculateB2BShippingQuotes,
  matchB2BShippingRate,
} from "./b2b-shipping";
import {
  fetchMidtransPayment,
  finalPaymentDeadline,
  isSettled,
  paymentOrder,
  settlePreorder,
} from "./midtrans-payments";
import { NextResponse } from "next/server";

type PreOrderPaymentKind = "DP" | "FINAL";

const SAFE_FLORIST_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
} as const;

export async function createPreOrderSnapPayment(
  request: Request,
  preOrderId: string,
  kind: PreOrderPaymentKind,
): Promise<NextResponse> {
  try {
    const { userId } = await requireAuth(request, ["FLORIST"]);

    if (!process.env.MIDTRANS_SERVER_KEY) {
      return NextResponse.json(
        { success: false, message: "Midtrans belum dikonfigurasi" },
        { status: 503 },
      );
    }

    const preOrder = await prisma.harvestPreOrder.findUnique({
      where: { id: preOrderId },
      include: {
        announcement: {
          select: {
            id: true,
            flowerName: true,
            harvestDate: true,
            supplierId: true,
          },
        },
        florist: {
          select: SAFE_FLORIST_SELECT,
        },
      },
    });

    if (!preOrder) {
      return NextResponse.json(
        { success: false, message: "Pre-order tidak ditemukan" },
        { status: 404 },
      );
    }

    if (preOrder.floristId !== userId) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: Pre-order ini bukan milik Anda",
        },
        { status: 403 },
      );
    }

    const now = new Date();
    let amount: number | null = null;
    let shippingCost = 0;
    let shippingCourier: string | null = preOrder.selectedCourier;
    let shippingService: string | null = preOrder.selectedService;

    if (kind === "DP") {
      if (preOrder.status !== "CONFIRMED") {
        return NextResponse.json(
          {
            success: false,
            message: `Pembayaran DP hanya dapat diproses saat status CONFIRMED. Status saat ini: ${preOrder.status}`,
          },
          { status: 400 },
        );
      }

      if (!preOrder.depositDeadline || now >= preOrder.depositDeadline) {
        return NextResponse.json(
          {
            success: false,
            message: `Batas waktu pembayaran DP (${PREORDER_DEPOSIT_DEADLINE_DAYS} hari) telah berakhir. Pre-order kedaluwarsa.`,
          },
          { status: 400 },
        );
      }

      amount = preOrder.depositAmount;
      if (!amount || amount <= 0) {
        return NextResponse.json(
          { success: false, message: "DP belum dihitung" },
          { status: 409 },
        );
      }
    } else {
      if (preOrder.status !== "DEPOSIT_PAID") {
        return NextResponse.json(
          {
            success: false,
            message: `Pelunasan hanya dapat diproses saat status DEPOSIT_PAID. Status saat ini: ${preOrder.status}`,
          },
          { status: 400 },
        );
      }

      amount = preOrder.remainingAmount;
      if (!amount || amount <= 0) {
        return NextResponse.json(
          { success: false, message: "Pelunasan belum dihitung" },
          { status: 409 },
        );
      }

      if (
        !preOrder.finalDeadline ||
        now >
          finalPaymentDeadline(
            preOrder.finalDeadline,
            preOrder.announcement.harvestDate,
          )
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Batas pelunasan pada hari panen telah terlewati; hubungi supplier untuk rekonsiliasi DP.",
          },
          { status: 409 },
        );
      }

      const body = await request.json().catch(() => ({}));
      const rawCourier =
        typeof body?.courier === "string" ? body.courier.trim() : "";
      const rawService =
        typeof body?.service === "string" ? body.service.trim() : "";

      if ((rawCourier && !rawService) || (!rawCourier && rawService)) {
        return NextResponse.json(
          {
            success: false,
            message: "Kurir dan layanan pengiriman harus dipilih lengkap.",
          },
          { status: 400 },
        );
      }

      if (rawCourier && rawService) {
        const quote = await calculateB2BShippingQuotes({
          supplierId: preOrder.announcement.supplierId,
          floristId: preOrder.floristId,
          itemName: preOrder.announcement.flowerName,
          itemValue: preOrder.totalPrice,
          quantity: preOrder.quantity,
        });
        const matchedRate = matchB2BShippingRate(
          quote.rates,
          rawCourier,
          rawService,
        );
        if (!matchedRate) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Opsi layanan pengiriman yang dipilih tidak tersedia. Silakan hitung ulang ongkir.",
            },
            { status: 400 },
          );
        }

        shippingCourier = matchedRate.courier.code;
        shippingService = matchedRate.courier.service_code;
        shippingCost = matchedRate.price;

        await prisma.harvestPreOrder.updateMany({
          where: { id: preOrder.id, status: "DEPOSIT_PAID" },
          data: {
            selectedCourier: shippingCourier,
            selectedService: shippingService,
            quotedShippingCost: shippingCost,
          },
        });
      } else {
        shippingCost = Math.max(0, preOrder.quotedShippingCost ?? 0);
      }
    }

    const midtransOrderId = paymentOrder(kind, preOrder.id);
    if (midtransOrderId.length > 50) {
      throw new Error("Midtrans order ID too long");
    }

    const grossAmount = kind === "FINAL" ? amount + shippingCost : amount;
    const itemNamePrefix = kind === "DP" ? "DP Pre-Order" : "Pelunasan";
    const itemDetails = [
      {
        id: `${kind}-${preOrder.id}`,
        price: amount,
        quantity: 1,
        name: `${itemNamePrefix} ${preOrder.announcement.flowerName}`.slice(
          0,
          50,
        ),
      },
    ];
    if (kind === "FINAL" && shippingCost > 0) {
      const label =
        shippingCourier && shippingService
          ? `Ongkir ${shippingCourier.toUpperCase()} ${shippingService.toUpperCase()}`
          : "Ongkos Kirim";
      itemDetails.push({
        id: "SHIPPING",
        price: shippingCost,
        quantity: 1,
        name: label.slice(0, 50),
      });
    }
    const transaction = await snap.createTransaction({
      transaction_details: {
        order_id: midtransOrderId,
        gross_amount: grossAmount,
      },
      item_details: itemDetails,
      customer_details: {
        first_name: preOrder.florist.name || "Florist Mitra",
        email: preOrder.florist.email || "",
        phone: preOrder.florist.phone || "",
      },
    });

    // Simpan orderId Midtrans di depositProof/finalProof agar florist dapat cek status pembayaran kapan saja
    if (kind === "DP" && !preOrder.depositProof?.startsWith("MIDTRANS:")) {
      await prisma.harvestPreOrder.updateMany({
        where: {
          id: preOrder.id,
          status: "CONFIRMED",
          OR: [
            { depositProof: null },
            { NOT: { depositProof: { startsWith: "MIDTRANS:" } } },
          ],
        },
        data: { depositProof: `MIDTRANS_ORDER:${midtransOrderId}` },
      });
    } else if (
      kind === "FINAL" &&
      !preOrder.finalProof?.startsWith("MIDTRANS:")
    ) {
      await prisma.harvestPreOrder.updateMany({
        where: {
          id: preOrder.id,
          status: "DEPOSIT_PAID",
          OR: [
            { finalProof: null },
            { NOT: { finalProof: { startsWith: "MIDTRANS:" } } },
          ],
        },
        data: { finalProof: `MIDTRANS_ORDER:${midtransOrderId}` },
      });
    }

    const dataPayload =
      kind === "DP"
        ? {
            snapToken: transaction.token,
            redirectUrl: transaction.redirect_url,
            depositAmount: amount,
            orderId: midtransOrderId,
          }
        : {
            snapToken: transaction.token,
            redirectUrl: transaction.redirect_url,
            remainingAmount: amount,
            shippingCost,
            totalAmount: grossAmount,
            orderId: midtransOrderId,
          };

    return NextResponse.json({
      success: true,
      message:
        kind === "DP"
          ? "Token pembayaran DP berhasil dibuat"
          : "Token pelunasan Midtrans berhasil dibuat",
      data: dataPayload,
    });
  } catch (error) {
    if (error instanceof B2BShippingError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status },
      );
    }
    reportServerError(`Error creating Midtrans ${kind} transaction:`, error);
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      {
        success: false,
        message:
          kind === "DP"
            ? "Gagal membuat transaksi Midtrans DP"
            : "Gagal membuat transaksi pelunasan Midtrans",
      },
      { status: 500 },
    );
  }
}

export async function confirmPreOrderMidtransPayment(
  request: Request,
  preOrderId: string,
  kind: PreOrderPaymentKind,
): Promise<NextResponse> {
  try {
    const { userId } = await requireAuth(request, ["FLORIST"]);
    const order = await prisma.harvestPreOrder.findUnique({
      where: { id: preOrderId },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, message: "Pre-order tidak ditemukan" },
        { status: 404 },
      );
    }
    if (order.floristId !== userId) {
      return NextResponse.json(
        { success: false, message: "Forbidden" },
        { status: 403 },
      );
    }

    const alreadySettled =
      (kind === "DP" &&
        ["DEPOSIT_PAID", "PAID", "SHIPPED", "DELIVERED"].includes(
          order.status,
        )) ||
      (kind === "FINAL" &&
        ["PAID", "SHIPPED", "DELIVERED"].includes(order.status));

    if (alreadySettled) {
      const current = await prisma.harvestPreOrder.findUnique({
        where: { id: preOrderId },
        include: {
          announcement: true,
          florist: { select: SAFE_FLORIST_SELECT },
        },
      });
      return NextResponse.json({
        success: true,
        message:
          kind === "DP"
            ? "Pembayaran DP sudah terverifikasi"
            : "Pelunasan sudah terverifikasi",
        data: { preOrder: current },
      });
    }

    const body = await request.json().catch(() => ({}));
    const rawProof = kind === "DP" ? order.depositProof : order.finalProof;
    const savedOrderId = rawProof?.startsWith("MIDTRANS_ORDER:")
      ? rawProof.replace("MIDTRANS_ORDER:", "").trim()
      : null;
    const explicitTransactionId =
      typeof body.transactionId === "string" && body.transactionId.trim()
        ? body.transactionId.trim()
        : null;
    const explicitOrderId =
      typeof body.orderId === "string" && body.orderId.trim()
        ? body.orderId.trim()
        : null;
    const queryId = explicitTransactionId || explicitOrderId || savedOrderId;

    if (!queryId) {
      return NextResponse.json(
        {
          success: false,
          message:
            "ID transaksi atau order pembayaran belum tersedia. Silakan mulai pembayaran terlebih dahulu.",
        },
        { status: 400 },
      );
    }

    const payment = await fetchMidtransPayment(queryId);
    if (
      explicitTransactionId &&
      payment.transaction_id !== explicitTransactionId &&
      payment.order_id !== explicitTransactionId
    ) {
      return NextResponse.json(
        { success: false, message: "Midtrans transaction ID mismatch" },
        { status: 409 },
      );
    }

    const result = await settlePreorder(payment, kind, preOrderId);
    const current = await prisma.harvestPreOrder.findUnique({
      where: { id: preOrderId },
      include: {
        announcement: true,
        florist: { select: SAFE_FLORIST_SELECT },
      },
    });

    const expectedStatus = kind === "DP" ? "DEPOSIT_PAID" : "PAID";
    const recordedProof =
      kind === "DP" ? current?.depositProof : current?.finalProof;

    if (
      !result.changed &&
      (result.reason !== "Already processed" ||
        !isSettled(payment) ||
        current?.status !== expectedStatus ||
        !payment.transaction_id ||
        recordedProof !== `MIDTRANS:${payment.transaction_id}` ||
        !payment.order_id.startsWith(`${kind}_${preOrderId}_`))
    ) {
      return NextResponse.json(
        { success: false, message: result.reason },
        { status: 409 },
      );
    }

    return NextResponse.json({ success: true, data: { preOrder: current } });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    reportServerError("Midtrans payment verification failed", error);
    return NextResponse.json(
      {
        success: false,
        message: "Tidak dapat memverifikasi pembayaran Midtrans",
      },
      { status: 502 },
    );
  }
}
