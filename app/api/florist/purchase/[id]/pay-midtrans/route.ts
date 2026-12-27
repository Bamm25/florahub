import { reportServerError } from "@/lib/server-error-report";
import { requireAuth } from "@/lib/middleware/requireAuth";
import { snap } from "@/lib/midtrans";
import prisma from "@/lib/prisma";
import { paymentOrder } from "@/lib/supply-chain/midtrans-payments";
import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

export const POST = withApiGuard(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  try {
    const { userId } = await requireAuth(request, ["FLORIST"]);
    const { id } = await params;
    const sale = await prisma.stockTransaction.findUnique({ where: { id }, include: { stock: true, florist: true } });
    if (!sale) return NextResponse.json({ success: false, message: "Pembelian tidak ditemukan" }, { status: 404 });
    if (sale.floristId !== userId) return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
    if (sale.status !== "PENDING") return NextResponse.json({ success: false, message: "Pembelian sudah diproses" }, { status: 409 });
    if (!sale.stock.isAvailable || sale.stock.quantity < sale.quantity) return NextResponse.json({ success: false, message: "Stok tidak mencukupi" }, { status: 409 });
    if (!process.env.MIDTRANS_SERVER_KEY) return NextResponse.json({ success: false, message: "Midtrans belum dikonfigurasi" }, { status: 503 });
    const orderId = paymentOrder("STOCK", id);
    if (orderId.length > 50) throw new Error("Midtrans order ID exceeds 50 characters");
    const shippingCost = Math.max(0, sale.quotedShippingCost ?? 0);
    const grossAmount = sale.totalPrice + shippingCost;
    const itemDetails = [
      { id: sale.stockId, price: sale.pricePerUnit, quantity: sale.quantity, name: sale.stock.name.slice(0, 50) },
    ];
    if (shippingCost > 0) {
      const label =
        sale.selectedCourier && sale.selectedService
          ? `Ongkir ${sale.selectedCourier.toUpperCase()} ${sale.selectedService.toUpperCase()}`
          : "Ongkos Kirim";
      itemDetails.push({
        id: "SHIPPING",
        price: shippingCost,
        quantity: 1,
        name: label.slice(0, 50),
      });
    }
    const transaction = await snap.createTransaction({
      transaction_details: { order_id: orderId, gross_amount: grossAmount },
      item_details: itemDetails,
      customer_details: { first_name: sale.florist.name, email: sale.florist.email },
    });
    // Simpan orderId di paymentProof agar bisa disinkronkan statusnya kapan saja
    await prisma.stockTransaction.update({
      where: { id },
      data: { paymentProof: `MIDTRANS_ORDER:${orderId}` },
    });
    return NextResponse.json({ success: true, data: { snapToken: transaction.token, redirectUrl: transaction.redirect_url, orderId } });
  } catch (error) {
    if (error instanceof NextResponse) return error;
    reportServerError("Midtrans direct stock payment error", error);
    return NextResponse.json({ success: false, message: "Gagal membuat transaksi Midtrans" }, { status: 502 });
  }
}, { entity: "StockTransaction" });
