import { requireAuth } from "@/lib/middleware/requireAuth";
import { parsePaginationParams } from "@/lib/config/domain";
import prisma from "@/lib/prisma";
import {
  B2BShippingError,
  calculateB2BShippingQuotes,
  matchB2BShippingRate,
} from "@/lib/supply-chain/b2b-shipping";
import { formatRupiah } from "@/lib/utils/formatters";
import type { Prisma, TransactionStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { createPurchaseSchema } from "@/lib/validations/schemas";
import { z } from "zod";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP POST untuk membuat transaksi pembelian stok dari supplier
export const POST = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi dan verifikasi hak akses florist
    const { userId } = await requireAuth(request, ["FLORIST"]);
    // Parsing dan validasi request body menggunakan skema Zod
    const body = await request.json();
    const validated = createPurchaseSchema.parse(body);
    const { stockId, quantity, courier, service } = validated;

    // Cari data stok bunga milik supplier aktif
    const stock = await prisma.stock.findUnique({
      where: { id: stockId },
      include: {
        supplier: {
          select: { role: true, isActive: true },
        },
      },
    });

    if (!stock) {
      return NextResponse.json(
        { success: false, message: "Stok tidak ditemukan" },
        { status: 404 },
      );
    }

    // Hanya stok katalog milik supplier aktif yang tersedia bisa dibeli langsung.
    if (
      !stock.isAvailable ||
      stock.quantity <= 0 ||
      stock.supplierId === userId ||
      stock.supplier.role !== "SUPPLIER" ||
      !stock.supplier.isActive
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Pasokan supplier tidak tersedia untuk pembelian langsung.",
        },
        { status: 400 },
      );
    }

    // Validasi ketersediaan kuantitas stok supplier
    if (stock.quantity < quantity) {
      return NextResponse.json(
        {
          success: false,
          message: `Stok tidak mencukupi. Tersedia: ${stock.quantity} tangkai, diminta: ${quantity} tangkai`,
        },
        { status: 400 },
      );
    }

    // Hitung total harga bunga (subtotal murni tanpa ongkir agar laporan supplier tetap akurat)
    const totalPrice = stock.pricePerUnit * quantity;

    // Jika florist memilih kurir & layanan, verifikasi tarif otoritatif dari Biteship
    let selectedCourier: string | null = null;
    let selectedService: string | null = null;
    let quotedShippingCost: number | null = null;
    if ((courier && !service) || (!courier && service)) {
      return NextResponse.json(
        {
          success: false,
          message: "Kurir dan layanan pengiriman harus dipilih lengkap.",
        },
        { status: 400 },
      );
    }
    if (courier && service) {
      const shippingQuote = await calculateB2BShippingQuotes({
        supplierId: stock.supplierId,
        floristId: userId,
        itemName: stock.name,
        itemValue: totalPrice,
        quantity,
      });
      const matchedRate = matchB2BShippingRate(
        shippingQuote.rates,
        courier,
        service,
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
      selectedCourier = matchedRate.courier.code;
      selectedService = matchedRate.courier.service_code;
      quotedShippingCost = matchedRate.price;
    }

    // Buat data transaksi pembelian stok baru di database
    const transaction = await prisma.stockTransaction.create({
      data: {
        stockId,
        floristId: userId,
        quantity,
        pricePerUnit: stock.pricePerUnit,
        totalPrice,
        selectedCourier,
        selectedService,
        quotedShippingCost,
        status: "PENDING",
      },
      include: {
        stock: {
          select: {
            name: true,
            variety: true,
            image: true,
            quantity: true,
            supplierId: true,
          },
        },
        florist: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    // Kirim notifikasi ke supplier kebun
    await prisma.notification.create({
      data: {
        userId: stock.supplierId,
        title: "Pesanan Pasokan Bunga Baru!",
        message: `Florist ${transaction.florist.name} memesan ${quantity} tangkai ${stock.name} (${formatRupiah(totalPrice)}). Silakan periksa di menu Penjualan & Pembayaran.`,
        type: "ORDER_CREATED",
        link: "/supplier/sales",
        isRead: false,
      },
    });

    // Kembalikan respon sukses pembuatan transaksi pembelian
    return NextResponse.json(
      {
        success: true,
        message: "Pesanan stok berhasil dibuat, menunggu pembayaran",
        data: transaction,
      },
      { status: 201 },
    );
  } catch (error) {
    // Tangani error validasi Zod, otorisasi, atau internal server error
    if (error instanceof B2BShippingError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status },
      );
    }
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
      { success: false, message: "Gagal membeli stok" },
      { status: 500 },
    );
  }
}, { entity: "StockTransaction" });

// Handler HTTP GET untuk mengambil riwayat transaksi pembelian stok florist
export const GET = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi dan verifikasi hak akses florist
    const { userId } = await requireAuth(request, ["FLORIST"]);
    // Ambil parameter filter status, stok, dan paginasi dari query string
    const { searchParams } = new URL(request.url);
    const { page, limit, skip } = parsePaginationParams(searchParams, 50, 100);
    const status = searchParams.get("status");
    const stockId = searchParams.get("stockId");
    // Susun filter query riwayat pembelian
    const whereClause: Prisma.StockTransactionWhereInput = {
      floristId: userId,
    };

    if (status) whereClause.status = status as TransactionStatus;
    if (stockId) whereClause.stockId = stockId;

    // Ambil data riwayat transaksi stok beserta relasi stok dan supplier
    const [transactions, total] = await Promise.all([
      prisma.stockTransaction.findMany({
        where: whereClause,
        include: {
          stock: {
            select: {
              id: true,
              name: true,
              variety: true,
              unit: true,
              image: true,
              supplier: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        skip,
        take: limit,
      }),
      prisma.stockTransaction.count({ where: whereClause }),
    ]);

    const totalPages = Math.ceil(total / limit);

    // Kembalikan respon sukses riwayat pembelian stok
    return NextResponse.json({
      success: true,
      message: "Riwayat pembelian berhasil diambil",
      data: {
        total,
        page,
        limit,
        totalPages,
        transactions,
      },
    });
  } catch (error) {
    // Tangani error otorisasi atau internal server error
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      { success: false, message: "Gagal mengambil riwayat pembelian" },
      { status: 500 },
    );
  }
}, { entity: "StockTransaction" });
