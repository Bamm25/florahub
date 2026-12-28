"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { formatRelativeTime } from "@/lib/utils/formatters";

type Notification = {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
};

// Normalisasi link agar selalu menuju halaman yang valid
function notificationHref(link: string | null) {
  if (!link) return "/orders";
  const normalized = link.replace(/^\/customer(?=\/orders(?:\/|$))/, "");
  return normalized.startsWith("/") ? normalized : `/${normalized}`;
}

export default function CustomerNotifications() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  // Fetch ulang saat dropdown dibuka, tab kembali aktif, dan setiap menit.
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications?limit=20", { cache: "no-store" });
      if (!response.ok) throw new Error("Gagal mengambil notifikasi");
      const json = await response.json();
      if (!json.success) throw new Error("Gagal mengambil notifikasi");
      setNotifications(json.data.notifications);
      setUnreadCount(json.data.unreadCount);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => { if (!document.hidden) void refresh(); }, 60_000);
    const onFocus = () => void refresh();
    const onNotificationsUpdated = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("florahub:notifications-updated", onNotificationsUpdated);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("florahub:notifications-updated", onNotificationsUpdated);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [open]);

  // Update server lebih dulu agar badge tidak mengklaim notifikasi sudah dibaca saat gagal.
  async function markRead(notification: Notification) {
    if (notification.isRead) return true;
    try {
      const response = await fetch(`/api/notifications/${notification.id}`, { method: "PATCH" });
      if (!response.ok || !(await response.json()).success) throw new Error("Gagal menandai notifikasi");
      setNotifications((items) => items.map((item) => item.id === notification.id ? { ...item, isRead: true } : item));
      setUnreadCount((count) => Math.max(0, count - 1));
      window.dispatchEvent(new Event("florahub:notifications-updated"));
      return true;
    } catch {
      setError(true);
      return false;
    }
  }

  async function markAllRead() {
    try {
      const response = await fetch("/api/notifications", { method: "PATCH" });
      if (!response.ok || !(await response.json()).success) throw new Error("Gagal menandai semua");
      setNotifications((items) => items.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
      setError(false);
      window.dispatchEvent(new Event("florahub:notifications-updated"));
    } catch {
      setError(true);
    }
  }

  const getNotificationCategory = (type: string) => {
    switch (type) {
      case "ORDER_CREATED":
        return "Pesanan";
      case "PAYMENT_SUCCESS":
        return "Pembayaran";
      case "SHIPMENT_UPDATE":
        return "Pengiriman";
      case "LOW_STOCK_ALERT":
        return "Stok";
      case "HARVEST_ANNOUNCEMENT":
        return "Panen";
      default:
        return "Info";
    }
  };

  return (
    <div className="relative" ref={container}>
      <button
        type="button"
        aria-label={`Notifikasi${unreadCount ? `, ${unreadCount} belum dibaca` : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => { setOpen((value) => !value); if (!open) void refresh(); }}
        className="relative flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-container hover:text-primary"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifikasi" className="fixed left-4 right-4 top-16 z-50 overflow-hidden rounded-2xl border border-border bg-card text-foreground sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-border px-4 py-3 bg-surface-container-low/50">
            <h2 className="font-semibold text-sm">Notifikasi</h2>
            {unreadCount > 0 && (
              <button type="button" onClick={() => void markAllRead()} className="text-xs font-semibold text-primary hover:underline">
                Tandai semua dibaca
              </button>
            )}
          </div>
          {error && <p role="alert" className="px-4 py-2 text-xs text-error">Gagal memperbarui notifikasi. <button type="button" onClick={() => void refresh()} className="underline">Coba lagi</button></p>}
          <div className="max-h-96 overflow-y-auto divide-y divide-border/60">
            {loading ? (
              <p className="p-6 text-center text-xs text-muted-foreground">Memuat notifikasi...</p>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs text-muted-foreground">Belum ada notifikasi.</p>
              </div>
            ) : (
              notifications.map((notification) => {
                const target = notificationHref(notification.link);
                return (
                  <Link
                    key={notification.id}
                    href={notificationHref(notification.link)}
                    onClick={(event) => {
                      event.preventDefault();
                      setOpen(false);
                      if (!notification.isRead) {
                        void markRead(notification);
                      }
                      router.push(target);
                    }}
                    className={`block px-4 py-3 transition-colors hover:bg-surface-container ${
                      notification.isRead ? "" : "bg-primary/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`block text-xs ${notification.isRead ? "font-medium text-foreground" : "font-bold text-foreground"}`}>
                        {notification.title}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {getNotificationCategory(notification.type)}
                        </span>
                        {!notification.isRead && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Belum dibaca" />
                        )}
                      </div>
                    </div>
                    <span className="mt-0.5 block text-xs text-muted-foreground line-clamp-2">
                      {notification.message}
                    </span>
                    <span className="mt-1 block font-mono text-[11px] text-muted-foreground">
                      {formatRelativeTime(notification.createdAt)}
                    </span>
                  </Link>
                );
              })
            )}
          </div>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-border bg-surface-container-low/50 px-4 py-2.5 text-center text-xs font-semibold text-primary hover:bg-surface-container transition-colors"
          >
            Lihat semua notifikasi &rarr;
          </Link>
        </div>
      )}
    </div>
  );
}
