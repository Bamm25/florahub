import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import {
  B2BShippingError,
  calculateB2BShippingQuotes,
} from "@/lib/supply-chain/b2b-shipping";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

const purchaseRatesSchema = z.object({
  stockId: z.string().min(1, "Stock ID wajib diisi"),
  quantity: z.coerce.number().int().positive("Quantity minimal 1"),
});

// Handler HTTP POST untuk menghitung tarif kurir B2B dari kebun supplier ke toko florist
export const POST = withApiGuard(
  async (request: Request) => {
    try {
      const { userId } = await requireAuth(request, ["FLORIST"]);
      const body = await request.json();
      const { stockId, quantity } = purchaseRatesSchema.parse(body);

      const stock = await prisma.stock.findUnique({
        where: { id: stockId },
        include: {
          supplier: { select: { id: true, role: true, isActive: true } },
        },
      });

      if (!stock) {
        return NextResponse.json(
          { success: false, message: "Stok tidak ditemukan" },
          { status: 404 },
        );
      }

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

      if (stock.quantity < quantity) {
        return NextResponse.json(
          {
            success: false,
            message: `Stok tidak mencukupi. Tersedia: ${stock.quantity} tangkai, diminta: ${quantity} tangkai`,
          },
          { status: 400 },
        );
      }

      const quote = await calculateB2BShippingQuotes({
        supplierId: stock.supplierId,
        floristId: userId,
        itemName: stock.name,
        itemValue: stock.pricePerUnit * quantity,
        quantity,
      });

      return NextResponse.json({
        success: true,
        message: "Tarif pengiriman B2B berhasil diambil",
        data: quote,
      });
    } catch (error) {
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
      if (error instanceof B2BShippingError) {
        return NextResponse.json(
          { success: false, message: error.message },
          { status: error.status },
        );
      }
      if (error instanceof NextResponse) {
        return error;
      }
      return NextResponse.json(
        { success: false, message: "Gagal mengambil tarif pengiriman B2B" },
        { status: 500 },
      );
    }
  },
  { entity: "StockTransaction" },
);
