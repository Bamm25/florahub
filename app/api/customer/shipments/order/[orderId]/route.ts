import { reportServerError } from "@/lib/server-error-report";
import { requireAuth } from "@/lib/middleware/requireAuth";
import { SHIPMENT_STATUS_RANK } from "@/lib/config/domain";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getBiteshipClient, mapBiteshipStatus } from "@/lib/biteship";
import { withApiGuard } from "@/lib/middleware/withApiGuard";

// Handler HTTP GET untuk mengambil informasi status pengiriman pesanan berdasarkan ID pesanan
export const GET = withApiGuard(async (request: Request, { params }: { params: Promise<{ orderId: string }> }) => {
  try {
    // Validasi sesi pengguna dan ambil ID pesanan dari parameter rute
    const { userId } = await requireAuth(request);
    const { orderId } = await params;

    // Ambil data pengiriman beserta relasi rincian pesanan
    const shipment = await prisma.shipment.findUnique({
      where: { orderId },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            userId: true,
            totalAmount: true,
            status: true,
          },
        },
      },
    });

    // Validasi keberadaan data pengiriman
    if (!shipment) {
      return NextResponse.json(
        {
          success: false,
          message: "Shipment tidak ditemukan untuk order ini",
        },
        { status: 404 },
      );
    }

    // Validasi hak kepemilikan pesanan oleh pengguna
    if (shipment.order.userId !== userId) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: Ini bukan order Anda",
        },
        { status: 403 },
      );
    }

    // Sinkronkan status pengiriman terkini dari Biteship bila belum berstatus terkirim
    let currentShipment = shipment;
    let currentOrderStatus = shipment.order.status;
    let trackingDetails: {
      status: string;
      history: Array<{
        note: string;
        status: string;
        updated_at: string;
        service_type?: string;
      }>;
      link: string | null;
    } | null = null;

    if (shipment.biteshipOrderId) {
      try {
        const biteshipClient = getBiteshipClient();
        const biteshipOrder = await biteshipClient.getOrder(shipment.biteshipOrderId);
        trackingDetails = {
          status: biteshipOrder.status,
          history: biteshipOrder.courier?.history || [],
          link: biteshipOrder.courier?.link || null,
        };

        if (shipment.status !== "DELIVERED") {
          const newStatus = mapBiteshipStatus(biteshipOrder.status);
          const waybillId = biteshipOrder.courier?.waybill_id || shipment.trackingNumber;

          const currentRank = SHIPMENT_STATUS_RANK[shipment.status] || 0;
          const nextRank = SHIPMENT_STATUS_RANK[newStatus] || 0;
          const shouldUpdateStatus = nextRank > currentRank;
          const finalStatus = shouldUpdateStatus ? newStatus : shipment.status;
          const isTrackingChanged = waybillId && waybillId !== shipment.trackingNumber;

          if (shouldUpdateStatus || isTrackingChanged) {
            currentShipment = await prisma.shipment.update({
              where: { id: shipment.id },
              data: {
                status: finalStatus,
                trackingNumber: waybillId,
                shippedAt: finalStatus === "SHIPPED" && !shipment.shippedAt ? new Date() : undefined,
                deliveredAt: finalStatus === "DELIVERED" && !shipment.deliveredAt ? new Date() : undefined,
              },
              include: {
                order: {
                  select: {
                    id: true,
                    orderNumber: true,
                    userId: true,
                    totalAmount: true,
                    status: true,
                  },
                },
              },
            });
            currentOrderStatus = currentShipment.order.status;
          }
        }

        const effectiveShipmentStatus = currentShipment.status;
        if (
          effectiveShipmentStatus === "SHIPPED" &&
          ["PAID", "PROCESSING", "READY_TO_SHIP"].includes(currentOrderStatus)
        ) {
          await prisma.order.update({
            where: { id: shipment.orderId },
            data: { status: "SHIPPED" },
          });
          currentOrderStatus = "SHIPPED";
          currentShipment = {
            ...currentShipment,
            order: { ...currentShipment.order, status: "SHIPPED" },
          };
        } else if (
          effectiveShipmentStatus === "DELIVERED" &&
          ["PAID", "PROCESSING", "READY_TO_SHIP", "SHIPPED"].includes(
            currentOrderStatus,
          )
        ) {
          await prisma.order.update({
            where: { id: shipment.orderId },
            data: { status: "DELIVERED" },
          });
          currentOrderStatus = "DELIVERED";
          currentShipment = {
            ...currentShipment,
            order: { ...currentShipment.order, status: "DELIVERED" },
          };
        }
      } catch (syncErr) {
        reportServerError("[CUSTOMER_TRACKING_SYNC_WARN]", syncErr);
      }
    }

    // Kirim respons berhasil beserta data informasi pengiriman
    return NextResponse.json({
      success: true,
      message: "Informasi pengiriman berhasil diambil",
      data: {
        shipment: currentShipment,
        tracking: trackingDetails,
        orderStatus: currentOrderStatus,
      },
    });
  } catch (error) {
    // Tangani galat otentikasi pengguna
    if (error instanceof NextResponse) {
      return error;
    }
    return NextResponse.json(
      { success: false, message: "Gagal mengambil informasi pengiriman" },
      { status: 500 },
    );
  }
}, { entity: "Shipment" });
