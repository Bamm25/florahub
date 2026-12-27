"use client";

import { NotificationCenter } from "@/components/layout/NotificationCenter";

export default function FloristNotificationsPage() {
  return (
    <NotificationCenter
      kicker="Notifikasi Studio"
      subtitle="Pesanan customer, pengiriman, panen mitra, dan stok bahan baku."
      totalDescription="Total notifikasi"
      unreadDescription="Belum dibaca"
      emptyDescription="Belum ada pemberitahuan baru."
      portalRole="FLORIST"
    />
  );
}
