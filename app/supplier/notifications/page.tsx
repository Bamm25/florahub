"use client";

import { NotificationCenter } from "@/components/layout/NotificationCenter";

export default function SupplierNotificationsPage() {
  return (
    <NotificationCenter
      kicker="Notifikasi Kebun"
      subtitle="Pesanan, pembayaran, dan pengiriman terbaru."
      totalDescription="Total pemberitahuan"
      unreadDescription="Belum dibaca"
      emptyDescription="Belum ada pesanan stok baru atau pembaruan pre-order."
      loadingMessage="Memuat notifikasi..."
      portalRole="SUPPLIER"
    />
  );
}
