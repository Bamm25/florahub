import { requireAuth } from "@/lib/middleware/requireAuth";
import prisma from "@/lib/prisma";
import {
  B2BShippingError,
  calculateB2BShippingQuotes,
} from "@/lib/supply-chain/b2b-shipping";
import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP POST untuk menghitung tarif kurir B2B saat florist hendak melunasi pre-order
export const POST = withApiGuard(
  async (
    request: Request,
    { params }: { params: Promise<{ id: string }> },
  ) => {
    try {
      const { userId } = await requireAuth(request, ["FLORIST"]);
      const { id } = await params;

      const preOrder = await prisma.harvestPreOrder.findUnique({
        where: { id },
        include: {
          announcement: {
            select: {
              id: true,
              flowerName: true,
              supplierId: true,
            },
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

      if (preOrder.status !== "DEPOSIT_PAID") {
        return NextResponse.json(
          {
            success: false,
            message: `Tarif ongkir pelunasan hanya dapat dihitung saat status DEPOSIT_PAID. Status saat ini: ${preOrder.status}`,
          },
          { status: 400 },
        );
      }

      const quote = await calculateB2BShippingQuotes({
        supplierId: preOrder.announcement.supplierId,
        floristId: preOrder.floristId,
        itemName: preOrder.announcement.flowerName,
        itemValue: preOrder.totalPrice,
        quantity: preOrder.quantity,
      });

      return NextResponse.json({
        success: true,
        message: "Tarif pengiriman pelunasan berhasil diambil",
        data: quote,
      });
    } catch (error) {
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
        {
          success: false,
          message: "Gagal mengambil tarif pengiriman pelunasan",
        },
        { status: 500 },
      );
    }
  },
  { entity: "HarvestPreOrder" },
);
