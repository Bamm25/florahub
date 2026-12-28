"use client";

import Link from "next/link";
import { LoadingSpinner, ErrorState } from "@/components/ui";
import { useDataFetching } from "@/hooks";
import { getFloristDashboard } from "@/lib/api/florist";
import { formatDate, formatRupiah } from "@/lib/utils/formatters";

// Halaman dasbor utama operasional toko florist
export default function FloristDashboardPage() {
  const { data, isLoading, error, refetch } = useDataFetching(
    (signal) => getFloristDashboard(signal),
    [],
  );

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PAID":
        return {
          label: "Perlu Diproses",
          color: "bg-warning/10 text-warning border-warning/25",
        };
      case "PROCESSING":
        return {
          label: "Sedang Dirakit",
          color: "bg-info/10 text-info border-info/25",
        };
      case "READY_TO_SHIP":
        return {
          label: "Siap Dikirim",
          color: "bg-primary/10 text-primary border-primary/20",
        };
      case "SHIPPED":
        return {
          label: "Dalam Pengiriman",
          color: "bg-info/10 text-info border-info/25",
        };
      case "DELIVERED":
        return {
          label: "Selesai",
          color: "bg-success/10 text-success border-success/20",
        };
      case "PENDING":
        return {
          label: "Menunggu Bayar",
          color: "bg-warning/10 text-warning border-warning/25",
        };
      case "CANCELLED":
        return {
          label: "Dibatalkan",
          color: "bg-surface-container-low text-muted-foreground border-border",
        };
      default:
        return {
          label: status.replaceAll("_", " "),
          color: "bg-surface-container-low text-muted-foreground border-border",
        };
    }
  };

  if (isLoading) {
    return <LoadingSpinner message="Memuat ringkasan toko..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Ringkasan belum dapat dimuat"
        error={error}
        onRetry={() => void refetch()}
      />
    );
  }

  const summary = data?.summary || {
    totalRevenue: 0,
    totalOrders: 0,
    productsSold: 0,
    activeProducts: 0,
    lowStockProducts: 0,
    averageRating: 0,
    pendingOrders: 0,
  };

  const recentOrders = data?.recentOrders || [];
  const floristInfo = data?.floristInfo;
  const hasValidPostalCode = Boolean(
    floristInfo?.address &&
      /^\d{5}$/.test(floristInfo.address.postalCode?.trim() || ""),
  );
  const needsAddressSetup = !floristInfo?.address || !hasValidPostalCode;

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Masthead */}
      <section className="flex flex-col gap-3 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold uppercase tracking-[0.16em] text-kicker">
            {floristInfo?.shopName || "Studio Florist"}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Ringkasan Operasional
          </h1>
        </div>
        {floristInfo?.address && (
          <p className="shrink-0 text-xs text-white/65">
            {floristInfo.address.city}, {floristInfo.address.province}
          </p>
        )}
      </section>

      {/* Peringatan Alamat atau Kode Pos Belum Valid */}
      {needsAddressSetup && (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning/35 bg-warning/[0.05] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="min-w-0 text-sm font-medium text-foreground">
            {!floristInfo?.address
              ? "Alamat asal pengiriman belum diatur. Lengkapi alamat dan kode pos 5 digit agar tarif kurir dapat dihitung otomatis."
              : "Kode pos alamat toko belum valid. Gunakan tepat 5 digit kode pos Indonesia agar tarif kurir dapat dihitung otomatis."}
          </p>
          <Link
            href="/florist/settings/shop?returnTo=/florist/dashboard"
            className="inline-flex min-h-10 w-full shrink-0 items-center justify-center rounded-sm bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-auto"
          >
            Atur Alamat
          </Link>
        </div>
      )}

      {/* Prioritas Hari Ini */}
      <section aria-labelledby="prioritas-heading" className="grid gap-4 sm:grid-cols-2">
        <h2 id="prioritas-heading" className="sr-only">
          Prioritas Hari Ini
        </h2>
        <Link
          href="/florist/orders?status=PAID"
          className={`group flex items-center justify-between gap-3 rounded-2xl border p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-4 sm:p-6 ${
            summary.pendingOrders > 0
              ? "border-warning/35 bg-warning/[0.04] hover:border-warning/60"
              : "border-border bg-surface hover:border-foreground/30"
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Pesanan Perlu Diproses
              </p>
              {summary.pendingOrders > 0 && (
                <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-semibold text-warning">
                  Perlu Tindakan
                </span>
              )}
            </div>
            <p
              className={`mt-2.5 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${
                summary.pendingOrders > 0 ? "text-warning" : "text-foreground"
              }`}
            >
              {summary.pendingOrders}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="shrink-0 text-sm font-semibold text-primary transition-transform group-hover:translate-x-0.5"
          >
            →
          </span>
        </Link>

        <Link
          href="/florist/products"
          className={`group flex items-center justify-between gap-3 rounded-2xl border p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:gap-4 sm:p-6 ${
            summary.lowStockProducts > 0
              ? "border-warning/35 bg-warning/[0.04] hover:border-warning/60"
              : "border-border bg-surface hover:border-foreground/30"
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Produk Stok Menipis (&lt; 10)
              </p>
              {summary.lowStockProducts > 0 && (
                <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-semibold text-warning">
                  Siapkan Produksi
                </span>
              )}
            </div>
            <p
              className={`mt-2.5 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${
                summary.lowStockProducts > 0
                  ? "text-warning"
                  : "text-foreground"
              }`}
            >
              {summary.lowStockProducts}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="shrink-0 text-sm font-semibold text-primary transition-transform group-hover:translate-x-0.5"
          >
            →
          </span>
        </Link>
      </section>

      {/* Kinerja Penjualan */}
      <section aria-labelledby="kinerja-heading">
        <h2 id="kinerja-heading" className="sr-only">
          Kinerja Penjualan
        </h2>
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-4">
          <div className="min-w-0 border-b border-r border-border p-4 sm:p-6 lg:border-b-0">
            <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
              Pendapatan Selesai
            </p>
            <p className="mt-2 break-words text-lg font-bold tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {formatRupiah(summary.totalRevenue)}
            </p>
          </div>
          <div className="min-w-0 border-b border-border p-4 sm:p-6 lg:border-b-0 lg:border-r">
            <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
              Total Pesanan
            </p>
            <p className="mt-2 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {summary.totalOrders.toLocaleString("id-ID")}
            </p>
          </div>
          <div className="min-w-0 border-r border-border p-4 sm:p-6">
            <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
              Buket Terjual
            </p>
            <p className="mt-2 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {summary.productsSold.toLocaleString("id-ID")}
            </p>
          </div>
          <div className="min-w-0 p-4 sm:p-6">
            <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
              Produk Aktif
            </p>
            <p className="mt-2 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {summary.activeProducts.toLocaleString("id-ID")}
            </p>
          </div>
        </div>
      </section>

      {/* Tabel Pesanan Terbaru */}
      <section
        aria-labelledby="recent-heading"
        className="overflow-hidden rounded-2xl border border-border bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
          <h2
            id="recent-heading"
            className="text-base font-bold tracking-tight text-foreground"
          >
            Pesanan Terbaru
          </h2>
          <Link
            href="/florist/orders"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm"
          >
            <span>Semua Pesanan</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        {recentOrders.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-muted-foreground">
              Belum ada pesanan masuk.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="divide-y divide-border md:hidden">
              {recentOrders.map((order) => {
                const badge = getStatusBadge(order.status);
                return (
                  <article key={order.id} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-all font-mono text-xs font-bold text-foreground">
                          {order.orderNumber}
                        </p>
                        <p className="mt-0.5 break-words text-sm font-medium text-foreground">
                          {order.user.name}
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.color}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <time
                        dateTime={order.createdAt}
                        className="tabular-nums text-muted-foreground"
                      >
                        {formatDate(order.createdAt)}
                      </time>
                      <span className="text-sm font-bold tabular-nums text-foreground">
                        {formatRupiah(order.totalAmount)}
                      </span>
                    </div>
                    <Link
                      href={`/florist/orders/${order.id}`}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-foreground/30 hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      Detail
                    </Link>
                  </article>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto overscroll-x-contain md:block">
              <table className="w-full min-w-160 text-left text-sm">
                <thead className="border-b border-border bg-surface-container-low/60 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-5 py-3.5 sm:px-6">
                      No. Pesanan
                    </th>
                    <th scope="col" className="px-5 py-3.5 sm:px-6">
                      Customer
                    </th>
                    <th scope="col" className="px-5 py-3.5 sm:px-6">
                      Tanggal
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right sm:px-6">
                      Total
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-center sm:px-6">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right sm:px-6">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentOrders.map((order) => {
                    const badge = getStatusBadge(order.status);
                    return (
                      <tr
                        key={order.id}
                        className="transition-colors hover:bg-surface-container-low/40"
                      >
                        <td className="px-5 py-4 font-mono text-xs font-semibold text-foreground sm:px-6">
                          {order.orderNumber}
                        </td>
                        <td className="px-5 py-4 font-medium text-foreground sm:px-6">
                          {order.user.name}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs tabular-nums text-muted-foreground sm:px-6">
                          <time dateTime={order.createdAt}>
                            {formatDate(order.createdAt)}
                          </time>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-right font-semibold tabular-nums text-foreground sm:px-6">
                          {formatRupiah(order.totalAmount)}
                        </td>
                        <td className="px-5 py-4 text-center sm:px-6">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.color}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right sm:px-6">
                          <Link
                            href={`/florist/orders/${order.id}`}
                            className="inline-flex min-h-9 items-center justify-center rounded-sm border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-foreground/30 hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            Detail
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
