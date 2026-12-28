"use client";

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import { Loader2 } from "lucide-react";
import { fetchAdminStats, type AdminDashboardStats } from "@/lib/api/admin";
import { formatRupiah } from "@/lib/utils/formatters";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import ErrorState from "@/components/ui/ErrorState";

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchStats = useCallback(
    async (signal?: AbortSignal, silent = false) => {
      try {
        if (silent) {
          setIsRefreshing(true);
        }
        const data = await fetchAdminStats(signal);
        if (!signal?.aborted) {
          setStats(data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Gagal memuat data analitik dasbor",
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchStats(controller.signal, false);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [fetchStats]);

  const handleRefresh = async () => {
    if (stats) {
      await fetchStats(undefined, true);
    } else {
      setIsLoading(true);
      await fetchStats(undefined, false);
    }
  };

  if (isLoading && !stats) {
    return <LoadingSpinner message="Memuat ringkasan platform..." />;
  }

  if (errorMessage && !stats) {
    return (
      <ErrorState
        title="Data Belum Dapat Dimuat"
        error={errorMessage}
        onRetry={() => void handleRefresh()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Editorial Gelap */}
      <section className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-4 py-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-7">
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Ringkasan Platform
        </h1>
        <div className="flex flex-col gap-2.5 min-[380px]:flex-row min-[380px]:flex-wrap min-[380px]:items-center">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing || isLoading}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50 min-[380px]:w-auto"
          >
            {isRefreshing && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>{isRefreshing ? "Menyegarkan..." : "Segarkan"}</span>
          </button>
          <Link
            href="/admin/orders"
            className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring min-[380px]:w-auto"
          >
            Pantau Pesanan
          </Link>
        </div>
      </section>

      {errorMessage && stats && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-error/30 bg-error/5 px-4 py-3 text-sm text-error"
        >
          <span className="min-w-0 break-words">{errorMessage}</span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="shrink-0 text-xs font-semibold underline"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {stats && (
        <>
          {/* Strip KPI 4-Sel Terpadu */}
          <section aria-labelledby="kpi-platform-heading">
            <h2 id="kpi-platform-heading" className="sr-only">
              Ringkasan Kinerja Platform
            </h2>
            <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-border bg-surface sm:grid-cols-2 xl:grid-cols-4">
              {/* Total Pengguna */}
              <Link
                href="/admin/users"
                className="group block min-w-0 border-b border-border p-4 transition-colors hover:bg-surface-dim focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary sm:border-r sm:p-5 xl:border-b-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors group-hover:text-primary">
                    Total Pengguna
                  </p>
                  <span
                    aria-hidden="true"
                    className="text-xs text-muted-foreground transition-colors group-hover:text-primary"
                  >
                    →
                  </span>
                </div>
                <p className="mt-2 break-words text-xl font-bold leading-tight tabular-nums text-foreground sm:mt-2.5 sm:text-2xl 2xl:text-3xl">
                  {stats.users.total.toLocaleString("id-ID")}
                </p>
                <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                  <span className="font-semibold text-success">
                    {stats.users.active.toLocaleString("id-ID")} aktif
                  </span>{" "}
                  · {stats.users.customers.toLocaleString("id-ID")} pelanggan
                </p>
              </Link>

              {/* GMV Lunas Customer (B2C) */}
              <div className="min-w-0 border-b border-border p-4 sm:p-5 xl:border-b-0 xl:border-r">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  GMV Terbayar B2C
                </p>
                <p className="mt-2 break-words text-xl font-bold leading-tight tabular-nums text-foreground sm:mt-2.5 sm:text-2xl 2xl:text-3xl">
                  {formatRupiah(stats.b2cOrders.settledRevenue)}
                </p>
                <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                  {stats.b2cOrders.deliveredCount.toLocaleString("id-ID")} selesai
                </p>
              </div>

              {/* Nilai Penjualan Stok B2B */}
              <Link
                href="/admin/orders?tab=B2B&type=DIRECT"
                className="group block min-w-0 border-b border-border p-4 transition-colors hover:bg-surface-dim focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary sm:border-b-0 sm:border-r sm:p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors group-hover:text-primary">
                    Pasokan Stok B2B
                  </p>
                  <span
                    aria-hidden="true"
                    className="text-xs text-muted-foreground transition-colors group-hover:text-primary"
                  >
                    →
                  </span>
                </div>
                <p className="mt-2 break-words text-xl font-bold leading-tight tabular-nums text-foreground sm:mt-2.5 sm:text-2xl 2xl:text-3xl">
                  {formatRupiah(stats.b2bSupply.directSales.settledRevenue)}
                </p>
                <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                  {stats.b2bSupply.directSales.total.toLocaleString("id-ID")}{" "}
                  transaksi
                </p>
              </Link>

              {/* Komitmen Pre-Order Panen B2B */}
              <Link
                href="/admin/orders?tab=B2B&type=PREORDER"
                className="group block min-w-0 p-4 transition-colors hover:bg-surface-dim focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary sm:p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors group-hover:text-primary">
                    Komitmen Panen B2B
                  </p>
                  <span
                    aria-hidden="true"
                    className="text-xs text-muted-foreground transition-colors group-hover:text-primary"
                  >
                    →
                  </span>
                </div>
                <p className="mt-2 break-words text-xl font-bold leading-tight tabular-nums text-foreground sm:mt-2.5 sm:text-2xl 2xl:text-3xl">
                  {formatRupiah(stats.b2bSupply.preOrders.committedValue)}
                </p>
                <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                  {stats.b2bSupply.preOrders.total.toLocaleString("id-ID")}{" "}
                  pre-order
                </p>
              </Link>
            </div>
          </section>

          {/* Breakdown Perbandingan Saluran: B2C vs B2B */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Panel Pesanan Retail B2C */}
            <section
              aria-labelledby="b2c-channel-heading"
              className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-5 xl:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
                <h2
                  id="b2c-channel-heading"
                  className="text-base font-bold text-foreground"
                >
                  Pesanan Retail (B2C)
                </h2>
                <span className="shrink-0 rounded-md border border-border bg-surface-container-low px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  Pelanggan → Florist
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-surface-container-low/50 p-3.5">
                  <span className="text-xs text-muted-foreground">
                    Total Pesanan
                  </span>
                  <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {stats.b2cOrders.total.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-surface-container-low/50 p-3.5">
                  <span className="text-xs text-muted-foreground">Selesai</span>
                  <p className="mt-1 text-xl font-bold tabular-nums text-success">
                    {stats.b2cOrders.deliveredCount.toLocaleString("id-ID")}
                  </p>
                </div>
                <Link
                  href="/admin/orders?tab=B2C&status=PENDING"
                  className="group block min-w-0 rounded-lg border border-border bg-surface-container-low/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-surface-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-warning">
                      Menunggu Bayar
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-xs text-muted-foreground transition-colors group-hover:text-primary"
                    >
                      →
                    </span>
                  </div>
                  <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {stats.b2cOrders.pendingCount.toLocaleString("id-ID")}
                  </p>
                </Link>
                <Link
                  href="/admin/orders?tab=B2C&status=CANCELLED"
                  className="group block min-w-0 rounded-lg border border-border bg-surface-container-low/50 p-3.5 transition-colors hover:border-primary/40 hover:bg-surface-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-error">
                      Dibatalkan
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-xs text-muted-foreground transition-colors group-hover:text-primary"
                    >
                      →
                    </span>
                  </div>
                  <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {stats.b2cOrders.cancelledCount.toLocaleString("id-ID")}
                  </p>
                </Link>
              </div>

              <Link
                href="/admin/coupons?tab=CATEGORIES"
                className="group mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5 text-xs text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="group-hover:underline">Katalog aktif</span>
                <span className="break-words font-semibold tabular-nums text-foreground transition-colors group-hover:text-primary">
                  {stats.catalog.activeProducts.toLocaleString("id-ID")}/
                  {stats.catalog.totalProducts.toLocaleString("id-ID")} produk ·{" "}
                  {stats.catalog.totalCategories.toLocaleString("id-ID")}{" "}
                  kategori →
                </span>
              </Link>
            </section>

            {/* Panel Rantai Pasok B2B */}
            <section
              aria-labelledby="b2b-channel-heading"
              className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-5 xl:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
                <h2
                  id="b2b-channel-heading"
                  className="text-base font-bold text-foreground"
                >
                  Pasokan Kebun (B2B)
                </h2>
                <span className="shrink-0 rounded-md border border-border bg-surface-container-low px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  Supplier → Florist
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-border bg-surface-container-low/50 p-3.5">
                  <span className="text-xs text-muted-foreground">
                    Stok Langsung
                  </span>
                  <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {stats.b2bSupply.directSales.total.toLocaleString("id-ID")}
                  </p>
                  <span className="mt-1 block text-xs tabular-nums text-muted-foreground">
                    {stats.b2bSupply.directSales.pendingCount.toLocaleString(
                      "id-ID",
                    )}{" "}
                    menunggu bayar
                  </span>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-surface-container-low/50 p-3.5">
                  <span className="text-xs text-muted-foreground">
                    Pre-Order Panen
                  </span>
                  <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {stats.b2bSupply.preOrders.total.toLocaleString("id-ID")}
                  </p>
                  <span className="mt-1 block text-xs tabular-nums text-muted-foreground">
                    {stats.b2bSupply.preOrders.waitingDepositCount.toLocaleString(
                      "id-ID",
                    )}{" "}
                    menunggu DP
                  </span>
                </div>
                <Link
                  href="/admin/orders?tab=B2B&type=PREORDER&status=PENDING"
                  className="group flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border bg-surface-container-low/50 px-3.5 py-3 transition-colors hover:border-primary/40 hover:bg-surface-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary min-[380px]:col-span-2"
                >
                  <span className="min-w-0 break-words text-xs font-medium text-foreground transition-colors group-hover:text-primary">
                    Pre-order menunggu konfirmasi kebun
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    <span className="rounded-full border border-warning/25 bg-warning/10 px-2.5 py-0.5 text-xs font-bold tabular-nums text-warning">
                      {stats.b2bSupply.preOrders.pendingApprovalCount.toLocaleString(
                        "id-ID",
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-xs text-muted-foreground transition-colors group-hover:text-primary"
                    >
                      →
                    </span>
                  </span>
                </Link>
              </div>

              <Link
                href="/admin/users?role=FLORIST"
                className="group mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5 text-xs text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="group-hover:underline">Mitra terdaftar</span>
                <span className="break-words font-semibold tabular-nums text-foreground transition-colors group-hover:text-primary">
                  {stats.users.florists.toLocaleString("id-ID")} florist ·{" "}
                  {stats.users.suppliers.toLocaleString("id-ID")} supplier →
                </span>
              </Link>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
