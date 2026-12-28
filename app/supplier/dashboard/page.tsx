"use client";
import { getSupplierDashboard, StockTransactionItem } from "@/lib/api/supplier";
import { formatDate, formatRupiah } from "@/lib/utils/formatters";
import { LoadingSpinner, ErrorState, StatusBadge } from "@/components/ui";
import PickupReadinessBanner from "@/components/supplier/PickupReadinessBanner";
import { useDataFetching } from "@/hooks";
import Image from "next/image";
import Link from "next/link";

function renderRecentSaleStatus(
  sale: Pick<StockTransactionItem, "status" | "biteshipOrderId">,
) {
  if (sale.status === "PAID" && sale.biteshipOrderId) {
    return (
      <span className="inline-flex items-center rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
        Menunggu Kurir
      </span>
    );
  }
  if (sale.status === "PAID" && !sale.biteshipOrderId) {
    return (
      <span className="inline-flex items-center rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
        Lunas · Perlu Resi
      </span>
    );
  }
  return <StatusBadge status={sale.status} variant="shipment" size="sm" />;
}

export default function SupplierDashboardPage() {
  const { data, isLoading, error, refetch } = useDataFetching(
    (signal) => getSupplierDashboard(signal),
    [],
  );

  if (isLoading) {
    return <LoadingSpinner message="Memuat ringkasan kebun & penjualan..." />;
  }

  // Tampilan jika terjadi kegagalan koneksi atau error server
  if (error || !data) {
    return (
      <ErrorState
        title="Ringkasan belum dapat dimuat"
        error={error || "Data ringkasan tidak ditemukan"}
        onRetry={() => void refetch()}
      />
    );
  }

  const summary = data.summary || {
    totalRevenue: 0,
    totalSales: 0,
    stockSold: 0,
    activeStocks: 0,
    lowStockAlert: 0,
    pendingTransactions: 0,
    readyToShipCount: 0,
    averageOrderValue: 0,
  };

  const harvestMetrics = data.harvestMetrics || {
    activeAnnouncements: 0,
    confirmedPreOrders: 0,
    pendingPreOrders: 0,
  };
  const topStocks = data.charts?.topStocks || [];
  const recentSales = data.recentSales || [];

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Header Dasbor Supplier */}
      <div className="rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:px-8 sm:py-8">
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
          Ringkasan Kebun
        </h1>
        <p className="mt-1.5 text-sm text-white/65 tabular-nums">
          {summary.activeStocks} varietas aktif · {harvestMetrics.activeAnnouncements} jadwal panen terbuka
        </p>
      </div>

      {data.pickupReadiness && !data.pickupReadiness.isReady && (
        <PickupReadinessBanner
          readiness={data.pickupReadiness}
          returnTo="/supplier/dashboard"
        />
      )}

      {/* Bagian 1: Antrean Perlu Tindakan */}
      <section aria-labelledby="prioritas-heading">
        <h2
          id="prioritas-heading"
          className="mb-3 text-base font-semibold text-foreground"
        >
          Perlu Tindakan
        </h2>
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-4">
          <Link
            href="/supplier/shipments?tab=ready"
            className="group min-w-0 border-b border-r border-border p-4 transition-colors hover:bg-surface-container-lowest sm:p-5 lg:border-b-0"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
                Perlu Resi
              </p>
              <span
                aria-hidden="true"
                className="shrink-0 text-xs font-semibold text-primary opacity-60 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              >
                →
              </span>
            </div>
            <p
              className={`mt-2 break-words text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
                (summary.readyToShipCount ?? 0) > 0
                  ? "text-warning"
                  : "text-foreground"
              }`}
            >
              {summary.readyToShipCount ?? 0}
            </p>
          </Link>

          <Link
            href="/supplier/harvest-announcements?filter=pending"
            className="group min-w-0 border-b border-border p-4 transition-colors hover:bg-surface-container-lowest sm:p-5 lg:border-b-0 lg:border-r"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
                Pre-Order Menunggu
              </p>
              <span
                aria-hidden="true"
                className="shrink-0 text-xs font-semibold text-primary opacity-60 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              >
                →
              </span>
            </div>
            <p
              className={`mt-2 break-words text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
                (harvestMetrics.pendingPreOrders ?? 0) > 0
                  ? "text-warning"
                  : "text-foreground"
              }`}
            >
              {harvestMetrics.pendingPreOrders ?? 0}
            </p>
          </Link>

          <Link
            href="/supplier/stocks"
            className="group min-w-0 border-r border-border p-4 transition-colors hover:bg-surface-container-lowest sm:p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
                Stok Menipis (&lt; 50)
              </p>
              <span
                aria-hidden="true"
                className="shrink-0 text-xs font-semibold text-primary opacity-60 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              >
                →
              </span>
            </div>
            <p
              className={`mt-2 break-words text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
                summary.lowStockAlert > 0 ? "text-warning" : "text-foreground"
              }`}
            >
              {summary.lowStockAlert}
            </p>
          </Link>

          <Link
            href="/supplier/sales"
            className="group min-w-0 p-4 transition-colors hover:bg-surface-container-lowest sm:p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
                Menunggu Bayar
              </p>
              <span
                aria-hidden="true"
                className="shrink-0 text-xs font-semibold text-primary opacity-60 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
              >
                →
              </span>
            </div>
            <p className="mt-2 break-words text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
              {summary.pendingTransactions}
            </p>
          </Link>
        </div>
      </section>

      {/* Bagian 2: Ringkasan Kinerja */}
      <section aria-labelledby="kinerja-heading">
        <h2
          id="kinerja-heading"
          className="mb-3 text-base font-semibold text-foreground"
        >
          Kinerja Penjualan
        </h2>
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-4">
          <div className="min-w-0 border-b border-r border-border p-4 sm:p-5 lg:border-b-0">
            <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
              Pendapatan Lunas
            </p>
            <p className="mt-2 break-words text-lg font-bold leading-tight tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {formatRupiah(summary.totalRevenue)}
            </p>
          </div>
          <div className="min-w-0 border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
            <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
              Bunga Terjual
            </p>
            <p className="mt-2 break-words text-lg font-bold leading-tight tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {summary.stockSold.toLocaleString("id-ID")}{" "}
              <span className="inline-block text-xs font-medium text-muted-foreground">
                tangkai
              </span>
            </p>
          </div>
          <div className="min-w-0 border-r border-border p-4 sm:p-5">
            <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
              Rata-rata Pesanan
            </p>
            <p className="mt-2 break-words text-lg font-bold leading-tight tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {formatRupiah(summary.averageOrderValue)}
            </p>
          </div>
          <div className="min-w-0 p-4 sm:p-5">
            <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
              Varietas Aktif
            </p>
            <p className="mt-2 break-words text-lg font-bold leading-tight tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-3xl">
              {summary.activeStocks}
            </p>
          </div>
        </div>
      </section>

      {/* Bagian 3: Bunga Terlaris & Jadwal Panen */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Kolom Kiri: 5 Varietas Bunga Terlaris */}
        <div className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-6">
          <div className="border-b border-border pb-3.5">
            <h3 className="text-base font-semibold tracking-normal text-foreground">
              5 Bunga Terlaris
            </h3>
          </div>
          <div className="mt-4 divide-y divide-border">
            {topStocks.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Belum ada data penjualan.
              </p>
            ) : (
              topStocks.map((stock) => (
                <div
                  key={stock.id}
                  className="flex items-center justify-between gap-2.5 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-container-low">
                      {stock.image ? (
                        <Image
                          src={stock.image}
                          alt={stock.name}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-display text-xs font-semibold italic text-primary/50">
                          {stock.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {stock.name}
                      </p>
                      <p className="truncate text-xs tabular-nums text-muted-foreground">
                        {stock.variety || "Standar"} · Sisa{" "}
                        {stock.quantity.toLocaleString("id-ID")}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-bold tabular-nums text-foreground sm:text-sm">
                      {stock.totalSold.toLocaleString("id-ID")} terjual
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {formatRupiah(stock.pricePerUnit)}/unit
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Kolom Kanan: Ringkasan Panen */}
        <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-border bg-surface p-4 sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3.5">
              <h3 className="text-base font-semibold tracking-normal text-foreground">
                Jadwal Panen
              </h3>
              <Link
                href="/supplier/harvest-announcements"
                className="shrink-0 text-xs font-semibold text-primary hover:underline"
              >
                Kelola →
              </Link>
            </div>
            <div className="mt-5 grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface-container-lowest">
              <div className="min-w-0 p-4 text-center sm:p-5">
                <p className="text-xs font-medium text-muted-foreground">
                  Jadwal Aktif
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                  {harvestMetrics.activeAnnouncements}
                </p>
              </div>
              <div className="min-w-0 p-4 text-center sm:p-5">
                <p className="text-xs font-medium text-muted-foreground">
                  Pre-Order Dikonfirmasi
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                  {harvestMetrics.confirmedPreOrders}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bagian 4: Penjualan Terkini */}
      <section
        aria-labelledby="sales-heading"
        className="overflow-hidden rounded-2xl border border-border bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
          <h2
            id="sales-heading"
            className="text-base font-semibold text-foreground"
          >
            Penjualan Terkini
          </h2>
          <Link
            href="/supplier/sales"
            className="shrink-0 text-xs font-semibold text-primary hover:underline"
          >
            Lihat semua →
          </Link>
        </div>

        {recentSales.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Belum ada transaksi penjualan.
          </div>
        ) : (
          <>
            {/* Daftar Ringkas Mobile (< md) */}
            <div className="divide-y divide-border md:hidden">
              {recentSales.map((sale) => (
                <article key={sale.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {sale.florist.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <time dateTime={sale.createdAt} className="tabular-nums">
                          {formatDate(sale.createdAt)}
                        </time>
                      </p>
                    </div>
                    <div className="shrink-0">
                      {renderRecentSaleStatus(sale)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-container-low">
                        {sale.stock.image ? (
                          <Image
                            src={sale.stock.image}
                            alt={sale.stock.name}
                            fill
                            unoptimized
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center font-display text-xs font-semibold italic text-primary/50">
                            {sale.stock.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {sale.stock.name}
                        </p>
                        <p className="truncate text-xs tabular-nums text-muted-foreground">
                          {sale.quantity.toLocaleString("id-ID")}{" "}
                          {sale.stock.unit || "tangkai"} ·{" "}
                          {sale.stock.variety || "Standar"}
                        </p>
                      </div>
                    </div>
                    <p className="shrink-0 text-sm font-bold tabular-nums text-foreground">
                      {formatRupiah(sale.totalPrice)}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            {/* Tabel Desktop (>= md) */}
            <div
              role="region"
              aria-label="Tabel penjualan terkini"
              className="hidden overflow-x-auto overscroll-x-contain md:block"
            >
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-container-lowest text-xs font-medium uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3.5 lg:px-6">
                      Tanggal
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6">
                      Florist
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6">
                      Bunga &amp; Jumlah
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6">
                      Total
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right lg:px-6">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentSales.map((sale) => (
                    <tr
                      key={sale.id}
                      className="hover:bg-surface-container-lowest/50"
                    >
                      <td className="whitespace-nowrap px-4 py-4 text-muted-foreground lg:px-6">
                        <time dateTime={sale.createdAt} className="tabular-nums">
                          {formatDate(sale.createdAt)}
                        </time>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 lg:px-6">
                        <p className="font-medium text-foreground">
                          {sale.florist.name}
                        </p>
                      </td>
                      <td className="px-4 py-4 lg:px-6">
                        <div className="flex items-center gap-3">
                          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-container-low">
                            {sale.stock.image ? (
                              <Image
                                src={sale.stock.image}
                                alt={sale.stock.name}
                                fill
                                unoptimized
                                className="object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center font-display text-xs font-semibold italic text-primary/50">
                                {sale.stock.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-foreground">
                              {sale.stock.name}
                            </p>
                            <p className="text-xs tabular-nums text-muted-foreground">
                              {sale.quantity.toLocaleString("id-ID")}{" "}
                              {sale.stock.unit || "tangkai"} ·{" "}
                              {sale.stock.variety || "Standar"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 font-semibold tabular-nums text-foreground lg:px-6">
                        {formatRupiah(sale.totalPrice)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-right lg:px-6">
                        {renderRecentSaleStatus(sale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
