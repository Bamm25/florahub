import { reportServerError } from "@/lib/server-error-report";
import { requireAuth } from "@/lib/middleware/requireAuth";
import {
  B2BShippingError,
  calculateB2BShippingQuotes,
  filterLockedB2BRates,
  hasLockedB2BCourier,
} from "@/lib/supply-chain/b2b-shipping";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP POST untuk mengecek tarif kurir Biteship dari kebun supplier ke florist
export const POST = withApiGuard(async (request: Request) => {
  try {
    const { userId } = await requireAuth(request, ["SUPPLIER"]);
    const body = await request.json();
    const { orderType, orderId } = body;

    if (
      !["PREORDER", "DIRECT_SALE"].includes(orderType) ||
      typeof orderId !== "string" ||
      !orderId
    ) {
      return NextResponse.json(
        { success: false, message: "orderType dan orderId wajib diisi" },
        { status: 400 },
      );
    }

    let supplierId = userId;
    let floristId = "";
    let itemName = "";
    let itemValue = 0;
    let quantity = 1;
    let selectedCourier: string | null = null;
    let selectedService: string | null = null;
    let quotedShippingCost: number | null = null;

    if (orderType === "PREORDER") {
      const preOrder = await prisma.harvestPreOrder.findUnique({
        where: { id: orderId },
        include: { announcement: true },
      });
      if (!preOrder) {
        return NextResponse.json(
          { success: false, message: "Pre-order tidak ditemukan" },
          { status: 404 },
        );
      }
      if (preOrder.announcement.supplierId !== userId)
        return NextResponse.json(
          { success: false, message: "Forbidden" },
          { status: 403 },
        );
      if (preOrder.status !== "PAID" || preOrder.biteshipOrderId)
        return NextResponse.json(
          { success: false, message: "Pesanan tidak siap dikirim" },
          { status: 409 },
        );
      supplierId = preOrder.announcement.supplierId;
      floristId = preOrder.floristId;
      itemName = preOrder.announcement.flowerName;
      itemValue = preOrder.totalPrice;
      quantity = preOrder.quantity;
      selectedCourier = preOrder.selectedCourier;
      selectedService = preOrder.selectedService;
      quotedShippingCost = preOrder.quotedShippingCost;
    } else {
      const sale = await prisma.stockTransaction.findUnique({
        where: { id: orderId },
        include: { stock: true },
      });
      if (!sale) {
        return NextResponse.json(
          { success: false, message: "Transaksi penjualan tidak ditemukan" },
          { status: 404 },
        );
      }
      if (sale.stock.supplierId !== userId)
        return NextResponse.json(
          { success: false, message: "Forbidden" },
          { status: 403 },
        );
      if (sale.status !== "PAID" || sale.biteshipOrderId)
        return NextResponse.json(
          { success: false, message: "Pesanan tidak siap dikirim" },
          { status: 409 },
        );
      supplierId = sale.stock.supplierId;
      floristId = sale.floristId;
      itemName = sale.stock.name;
      itemValue = sale.totalPrice;
      quantity = sale.quantity;
      selectedCourier = sale.selectedCourier;
      selectedService = sale.selectedService;
      quotedShippingCost = sale.quotedShippingCost;
    }

    const quote = await calculateB2BShippingQuotes({
      supplierId,
      floristId,
      itemName,
      itemValue,
      quantity,
    });

    const isLocked = hasLockedB2BCourier(selectedCourier, selectedService);
    const finalRates = isLocked
      ? filterLockedB2BRates(quote.rates, selectedCourier, selectedService)
      : quote.rates;

    const lockedCourier = isLocked
      ? {
          courier: selectedCourier!,
          service: selectedService!,
          shippingCost: quotedShippingCost ?? 0,
        }
      : null;

    return NextResponse.json({
      success: true,
      message:
        isLocked && finalRates.length === 0
          ? `Tarif untuk kurir pilihan florist (${selectedCourier!.toUpperCase()} · ${selectedService!.toUpperCase()}) tidak tersedia saat ini`
          : undefined,
      data: {
        origin: quote.origin,
        destination: quote.destination,
        weightInGrams: quote.weightInGrams,
        lockedCourier,
        rates: finalRates,
      },
    });
  } catch (error) {
    if (error instanceof B2BShippingError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status },
      );
    }
    reportServerError("Error calculating Biteship rates for supplier:", error);
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      {
        success: false,
        message: "Gagal menghitung tarif kurir Biteship",
      },
      { status: 500 },
    );
  }
}, { entity: "Shipment" });
