import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import { evaluateSupplierPickupReadiness } from "@/lib/supply-chain/supplier-readiness";
import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

const SETTLED_SALE_STATUSES = ["PAID", "SHIPPED", "DELIVERED"] as const;

// Handler HTTP GET untuk mengambil metrik dan statistik dashboard supplier
export const GET = withApiGuard(async (request: Request) => {
  try {
    // Autentikasi dan verifikasi hak akses supplier
    const { userId } = await requireAuth(request, ["SUPPLIER"]);
    // Hitung total pendapatan dari transaksi yang sudah lunas hingga selesai
    const revenueData = await prisma.stockTransaction.aggregate({
      where: {
        stock: {
          supplierId: userId,
        },
        status: { in: [...SETTLED_SALE_STATUSES] },
      },
      _sum: {
        totalPrice: true,
      },
    });

    const totalRevenue = revenueData._sum.totalPrice || 0;

    // Hitung total jumlah seluruh transaksi penjualan
    const totalSales = await prisma.stockTransaction.count({
      where: {
        stock: {
          supplierId: userId,
        },
      },
    });

    // Hitung total kuantitas stok yang terjual pada transaksi yang sudah lunas hingga selesai
    const stockSoldData = await prisma.stockTransaction.aggregate({
      where: {
        stock: {
          supplierId: userId,
        },
        status: { in: [...SETTLED_SALE_STATUSES] },
      },
      _sum: {
        quantity: true,
      },
    });

    const stockSold = stockSoldData._sum.quantity || 0;

    // Hitung total varian stok aktif yang tersedia (isAvailable & quantity > 0)
    const activeStocks = await prisma.stock.count({
      where: {
        supplierId: userId,
        isAvailable: true,
        quantity: {
          gt: 0,
        },
      },
    });

    // Hitung peringatan stok menipis dengan kuantitas 1..49 unit pada stok aktif
    const lowStockAlert = await prisma.stock.count({
      where: {
        supplierId: userId,
        isAvailable: true,
        quantity: {
          gt: 0,
          lt: 50,
        },
      },
    });

    // Hitung jumlah transaksi yang masih menunggu pembayaran (PENDING) dan siap dibuatkan resi
    const [pendingTransactions, readyDirectSales, readyPreOrders] =
      await Promise.all([
        prisma.stockTransaction.count({
          where: {
            stock: {
              supplierId: userId,
            },
            status: "PENDING",
          },
        }),
        prisma.stockTransaction.count({
          where: {
            stock: {
              supplierId: userId,
            },
            status: "PAID",
            shippedAt: null,
            biteshipOrderId: null,
          },
        }),
        prisma.harvestPreOrder.count({
          where: {
            announcement: {
              supplierId: userId,
            },
            status: "PAID",
            shippedAt: null,
            biteshipOrderId: null,
          },
        }),
      ]);

    const readyToShipCount = readyDirectSales + readyPreOrders;

    // Hitung rata-rata nilai transaksi penjualan yang sudah lunas hingga selesai
    const avgOrderData = await prisma.stockTransaction.aggregate({
      where: {
        stock: {
          supplierId: userId,
        },
        status: { in: [...SETTLED_SALE_STATUSES] },
      },
      _avg: {
        totalPrice: true,
      },
    });

    const averageOrderValue = avgOrderData._avg.totalPrice
      ? Math.round(Number(avgOrderData._avg.totalPrice))
      : 0;

    // Ambil data transaksi penjualan dalam 6 bulan terakhir untuk tren pendapatan bulanan
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyTransactions = await prisma.stockTransaction.findMany({
      where: {
        stock: {
          supplierId: userId,
        },
        status: { in: [...SETTLED_SALE_STATUSES] },
        createdAt: {
          gte: sixMonthsAgo,
        },
      },
      select: {
        totalPrice: true,
        createdAt: true,
      },
    });

    // Format agregasi data pendapatan bulanan untuk diagram grafik
    const monthlyRevenue = monthlyTransactions.reduce<Record<string, number>>(
      (acc, transaction) => {
        const month = transaction.createdAt.toISOString().slice(0, 7);
        if (!acc[month]) {
          acc[month] = 0;
        }
        acc[month] += transaction.totalPrice;
        return acc;
      },
      {},
    );

    const monthlyRevenueChart = Object.entries(monthlyRevenue)
      .map(([month, revenue]) => ({
        month,
        revenue,
      }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Ambil 5 stok terlaris berdasarkan kuantitas penjualan
    const topStocks = await prisma.stockTransaction.groupBy({
      by: ["stockId"],
      where: {
        stock: {
          supplierId: userId,
        },
        status: { in: [...SETTLED_SALE_STATUSES] },
      },
      _sum: {
        quantity: true,
      },
      orderBy: {
        _sum: {
          quantity: "desc",
        },
      },
      take: 5,
    });

    const stockIds = topStocks.map((t) => t.stockId);
    const stocks = await prisma.stock.findMany({
      where: {
        id: { in: stockIds },
        supplierId: userId,
      },
      select: {
        id: true,
        name: true,
        variety: true,
        image: true,
        pricePerUnit: true,
        quantity: true,
      },
    });

    const stockMap = new Map(stocks.map((s) => [s.id, s]));
    const topStocksWithDetails = topStocks.map((item) => ({
      ...stockMap.get(item.stockId),
      totalSold: item._sum.quantity || 0,
    }));

    // Hitung jumlah pengumuman panen aktif, pre-order terkonfirmasi, dan pre-order menunggu konfirmasi
    const [activeAnnouncements, confirmedPreOrders, pendingPreOrders] =
      await Promise.all([
        prisma.harvestAnnouncement.count({
          where: {
            supplierId: userId,
            isActive: true,
          },
        }),
        prisma.harvestPreOrder.count({
          where: {
            announcement: {
              supplierId: userId,
            },
            status: "CONFIRMED",
          },
        }),
        prisma.harvestPreOrder.count({
          where: {
            announcement: {
              supplierId: userId,
            },
            status: "PENDING",
          },
        }),
      ]);

    // Ambil riwayat 5 transaksi penjualan terkini
    const recentSalesRaw = await prisma.stockTransaction.findMany({
      where: {
        stock: {
          supplierId: userId,
        },
      },
      select: {
        id: true,
        quantity: true,
        totalPrice: true,
        status: true,
        biteshipOrderId: true,
        createdAt: true,
        stock: {
          select: {
            name: true,
            variety: true,
            unit: true,
            image: true,
          },
        },
        florist: {
          select: {
            name: true,
            email: true,
            floristProfile: {
              select: {
                shopName: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 5,
    });

    const recentSales = recentSalesRaw.map((sale) => ({
      id: sale.id,
      quantity: sale.quantity,
      totalPrice: sale.totalPrice,
      status: sale.status,
      biteshipOrderId: sale.biteshipOrderId,
      createdAt: sale.createdAt,
      stock: sale.stock,
      florist: {
        name: sale.florist.floristProfile?.shopName || sale.florist.name,
        email: sale.florist.email,
      },
    }));

    // Evaluasi kesiapan data kontak & alamat penjemputan kebun untuk pengiriman
    const [supplierUser, supplierAddresses] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, phone: true },
      }),
      prisma.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      }),
    ]);

    const pickupReadiness = evaluateSupplierPickupReadiness(
      supplierUser,
      supplierAddresses,
    );

    // Kembalikan respon sukses data ringkasan dashboard supplier
    return NextResponse.json({
      success: true,
      message: "Dashboard data berhasil diambil",
      data: {
        summary: {
          totalRevenue,
          totalSales,
          stockSold,
          activeStocks,
          lowStockAlert,
          pendingTransactions,
          readyToShipCount,
          averageOrderValue,
        },
        harvestMetrics: {
          activeAnnouncements,
          confirmedPreOrders,
          pendingPreOrders,
        },
        charts: {
          monthlyRevenue: monthlyRevenueChart,
          topStocks: topStocksWithDetails,
        },
        recentSales,
        pickupReadiness,
      },
    });
  } catch (error) {
    // Tangani error otorisasi atau internal server error
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      { success: false, message: "Gagal mengambil dashboard data" },
      { status: 500 },
    );
  }
}, { entity: "Dashboard" });
