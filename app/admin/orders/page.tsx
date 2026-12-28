"use client";

import Modal from "@/components/forms/Modal";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import FilterBar from "@/components/ui/FilterBar";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import Pagination from "@/components/ui/Pagination";
import SearchInput from "@/components/ui/SearchInput";
import TabNavigation from "@/components/ui/TabNavigation";
import TrackingProgressTrack from "@/components/ui/TrackingProgressTrack";
import {
  fetchAdminOrders,
  fetchAdminSupplyOrders,
  type AdminB2COrderItem,
  type AdminOrdersPage,
  type AdminOrderStatus,
  type AdminSupplyItem,
  type AdminSupplyPage,
  type AdminSupplyType,
} from "@/lib/api/admin";
import { formatDate, formatDateTime, formatRupiah } from "@/lib/utils/formatters";
import {
  AlertTriangle,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

type MonitoringTab = "B2C" | "B2B";

const B2C_TRACKING_STEPS = [
  "Pesanan Dibuat",
  "Pembayaran Lunas",
  "Dikirim Kurir",
  "Pesanan Selesai",
] as const;

const B2B_DIRECT_STEPS = [
  "Pesanan Dibuat",
  "Pembayaran Lunas",
  "Dikirim Kurir",
  "Diterima Florist",
] as const;

const B2B_PREORDER_STEPS = [
  "Pre-Order Dibuat",
  "DP & Pelunasan",
  "Dikirim Kurir",
  "Diterima Florist",
] as const;

const b2cStatusFilters = [
  { id: "ALL", label: "Semua" },
  { id: "PENDING", label: "Menunggu Bayar" },
  { id: "PAID", label: "Dibayar" },
  { id: "PROCESSING", label: "Diproses" },
  { id: "READY_TO_SHIP", label: "Siap Kirim" },
  { id: "SHIPPED", label: "Dikirim" },
  { id: "DELIVERED", label: "Selesai" },
  { id: "CANCELLED", label: "Dibatalkan" },
];

const directSupplyStatusFilters = [
  { id: "ALL", label: "Semua" },
  { id: "PENDING", label: "Menunggu" },
  { id: "PAID", label: "Dibayar" },
  { id: "SHIPPED", label: "Dikirim" },
  { id: "DELIVERED", label: "Diterima" },
  { id: "CANCELLED", label: "Dibatalkan" },
];

const preOrderSupplyStatusFilters = [
  { id: "ALL", label: "Semua" },
  { id: "PENDING", label: "Menunggu Konfirmasi" },
  { id: "CONFIRMED", label: "Menunggu DP" },
  { id: "DEPOSIT_PAID", label: "DP Dibayar" },
  { id: "PAID", label: "Lunas" },
  { id: "SHIPPED", label: "Dikirim" },
  { id: "DELIVERED", label: "Diterima" },
  { id: "CANCELLED", label: "Dibatalkan" },
  { id: "EXPIRED", label: "Kedaluwarsa" },
];

const statusDisplayMap: Record<string, { label: string; className: string }> = {
  PENDING: {
    label: "Menunggu",
    className: "border-warning/25 bg-warning/10 text-warning",
  },
  CONFIRMED: {
    label: "Menunggu DP",
    className: "border-warning/25 bg-warning/10 text-warning",
  },
  DEPOSIT_PAID: {
    label: "DP Dibayar",
    className: "border-primary/25 bg-primary/10 text-primary",
  },
  PAID: {
    label: "Dibayar",
    className: "border-success/25 bg-success/10 text-success",
  },
  PROCESSING: {
    label: "Diproses",
    className: "border-primary/25 bg-primary/10 text-primary",
  },
  READY_TO_SHIP: {
    label: "Siap Kirim",
    className: "border-primary/25 bg-primary/10 text-primary",
  },
  SHIPPED: {
    label: "Dikirim",
    className: "border-info/25 bg-info/10 text-info",
  },
  DELIVERED: {
    label: "Selesai",
    className: "border-success/25 bg-success/10 text-success",
  },
  CANCELLED: {
    label: "Dibatalkan",
    className: "border-error/25 bg-error/10 text-error",
  },
  FAILED: {
    label: "Gagal",
    className: "border-error/25 bg-error/10 text-error",
  },
  EXPIRED: {
    label: "Kedaluwarsa",
    className: "border-border bg-surface-container text-muted-foreground",
  },
};

function renderStatusBadge(status: string) {
  const cfg = statusDisplayMap[status] ?? {
    label: status,
    className: "border-border bg-surface-container text-muted-foreground",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}

function getB2CTrackingProgress(order: AdminB2COrderItem) {
  const isCancelled = order.status === "CANCELLED";
  const isCompletedAll = order.status === "DELIVERED";
  let activeStepIndex = 0;

  if (isCompletedAll) {
    activeStepIndex = 3;
  } else if (order.status === "SHIPPED") {
    activeStepIndex = 2;
  } else if (
    ["PAID", "PROCESSING", "READY_TO_SHIP"].includes(order.status) ||
    order.payment?.status === "PAID"
  ) {
    activeStepIndex = 1;
  }

  return { isCancelled, isCompletedAll, activeStepIndex };
}

function getB2BTrackingProgress(supply: AdminSupplyItem) {
  const isCancelled =
    supply.status === "CANCELLED" || supply.status === "EXPIRED";
  const isCompletedAll = supply.status === "DELIVERED";
  let activeStepIndex = 0;

  if (isCompletedAll) {
    activeStepIndex = 3;
  } else if (supply.status === "SHIPPED") {
    activeStepIndex = 2;
  } else if (
    (supply.type === "DIRECT" && supply.status === "PAID") ||
    (supply.type === "PREORDER" &&
      ["DEPOSIT_PAID", "PAID"].includes(supply.status))
  ) {
    activeStepIndex = 1;
  }

  return {
    steps: supply.type === "PREORDER" ? B2B_PREORDER_STEPS : B2B_DIRECT_STEPS,
    isCancelled,
    isCompletedAll,
    activeStepIndex,
  };
}

const validB2CStatusIds = new Set(b2cStatusFilters.map((item) => item.id));
const validDirectStatusIds = new Set(
  directSupplyStatusFilters.map((item) => item.id),
);
const validPreOrderStatusIds = new Set(
  preOrderSupplyStatusFilters.map((item) => item.id),
);

function parsePositivePage(raw: string | null): number {
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : 1;
}

function AdminOrdersMonitoringContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialTab: MonitoringTab =
    searchParams.get("tab")?.trim().toUpperCase() === "B2B" ? "B2B" : "B2C";
  const initialSupplyType: AdminSupplyType =
    searchParams.get("type")?.trim().toUpperCase() === "PREORDER"
      ? "PREORDER"
      : "DIRECT";
  const initialSearch = searchParams.get("search")?.trim() ?? "";

  const [activeTab, setActiveTab] = useState<MonitoringTab>(() => initialTab);
  const [supplyType, setSupplyType] = useState<AdminSupplyType>(
    () => initialSupplyType,
  );
  const [statusFilter, setStatusFilter] = useState(() => {
    const rawStatus = searchParams.get("status")?.trim().toUpperCase();
    if (!rawStatus) return "ALL";
    if (initialTab === "B2C") {
      return validB2CStatusIds.has(rawStatus) ? rawStatus : "ALL";
    }
    const validSet =
      initialSupplyType === "PREORDER"
        ? validPreOrderStatusIds
        : validDirectStatusIds;
    return validSet.has(rawStatus) ? rawStatus : "ALL";
  });
  const [anomalyOnly, setAnomalyOnly] = useState(
    () => searchParams.get("anomalyOnly") === "true",
  );
  const [query, setQuery] = useState(() => initialSearch);
  const [search, setSearch] = useState(() => initialSearch);
  const [page, setPage] = useState(() =>
    parsePositivePage(searchParams.get("page")),
  );

  const [b2cData, setB2cData] = useState<AdminOrdersPage | null>(null);
  const [b2bData, setB2bData] = useState<AdminSupplyPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [selectedOrder, setSelectedOrder] = useState<AdminB2COrderItem | null>(
    null,
  );
  const [selectedSupply, setSelectedSupply] = useState<AdminSupplyItem | null>(
    null,
  );

  // Sinkronisasi state filter ke URL query string
  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (activeTab === "B2B") {
      nextParams.set("tab", "B2B");
      if (supplyType !== "DIRECT") nextParams.set("type", supplyType);
    }
    if (statusFilter !== "ALL") nextParams.set("status", statusFilter);
    if (anomalyOnly) nextParams.set("anomalyOnly", "true");
    if (search) nextParams.set("search", search);
    if (page > 1) nextParams.set("page", String(page));

    const nextQuery = nextParams.toString();
    if (nextQuery !== searchParams.toString()) {
      const nextUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
      router.replace(nextUrl, { scroll: false });
    }
  }, [
    activeTab,
    supplyType,
    statusFilter,
    anomalyOnly,
    search,
    page,
    pathname,
    router,
    searchParams,
  ]);

  // Debounce pencarian agar tidak membanjiri API saat mengetik
  useEffect(() => {
    if (query.trim() === search) return;
    const timer = window.setTimeout(() => {
      if (activeTab === "B2C") {
        setB2cData(null);
      } else {
        setB2bData(null);
      }
      setLoading(true);
      setSearch(query.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, search, activeTab]);

  const reload = useCallback((silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setError(null);
    }
    setRefreshKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (query.trim() !== search) return;
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          if (activeTab === "B2C") {
            const res = await fetchAdminOrders(
              {
                page,
                limit: 20,
                status:
                  statusFilter === "ALL"
                    ? undefined
                    : (statusFilter as AdminOrderStatus),
                anomalyOnly: anomalyOnly || undefined,
                search: search || undefined,
              },
              controller.signal,
            );
            if (!controller.signal.aborted) {
              const safeTotalPages = Math.max(1, res.pagination.totalPages);
              if (res.pagination.total > 0 && page > safeTotalPages) {
                setPage(safeTotalPages);
                return;
              }
              setB2cData(res);
              setError(null);
              setLoading(false);
              setRefreshing(false);
            }
          } else {
            const res = await fetchAdminSupplyOrders(
              {
                type: supplyType,
                page,
                limit: 20,
                status: statusFilter === "ALL" ? undefined : statusFilter,
                anomalyOnly: anomalyOnly || undefined,
                search: search || undefined,
              },
              controller.signal,
            );
            if (!controller.signal.aborted) {
              const safeTotalPages = Math.max(1, res.pagination.totalPages);
              if (res.pagination.total > 0 && page > safeTotalPages) {
                setPage(safeTotalPages);
                return;
              }
              setB2bData(res);
              setError(null);
              setLoading(false);
              setRefreshing(false);
            }
          }
        } catch (err) {
          if (
            controller.signal.aborted ||
            (err instanceof Error && err.name === "AbortError")
          ) {
            return;
          }
          setError(
            err instanceof Error
              ? err.message
              : "Gagal memuat data monitoring transaksi",
          );
          setLoading(false);
          setRefreshing(false);
        }
      })();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    activeTab,
    supplyType,
    statusFilter,
    anomalyOnly,
    page,
    search,
    query,
    refreshKey,
  ]);

  const handleTabChange = (nextTabId: string) => {
    const nextTab = nextTabId === "B2B" ? "B2B" : "B2C";
    if (nextTab === activeTab) return;
    setB2cData(null);
    setB2bData(null);
    setLoading(true);
    setRefreshing(false);
    setError(null);
    setActiveTab(nextTab);
    setStatusFilter("ALL");
    setAnomalyOnly(false);
    setQuery("");
    setSearch("");
    setPage(1);
  };

  const handleSupplyTypeChange = (nextType: AdminSupplyType) => {
    if (nextType === supplyType) return;
    setB2bData(null);
    setLoading(true);
    setRefreshing(false);
    setError(null);
    setSupplyType(nextType);
    setStatusFilter("ALL");
    setPage(1);
  };

  const activeFilters =
    activeTab === "B2C"
      ? b2cStatusFilters
      : supplyType === "DIRECT"
        ? directSupplyStatusFilters
        : preOrderSupplyStatusFilters;

  const activeData = activeTab === "B2C" ? b2cData : b2bData;
  const activePagination = activeData?.pagination;

  const currentAnomalyCount =
    activeTab === "B2C"
      ? (b2cData?.orders.filter((item) => item.reconciliation.hasAnomaly)
          .length ?? 0)
      : (b2bData?.items.filter((item) => item.reconciliation.hasAnomaly)
          .length ?? 0);

  const selectedOrderProgress = selectedOrder
    ? getB2CTrackingProgress(selectedOrder)
    : null;
  const selectedSupplyProgress = selectedSupply
    ? getB2BTrackingProgress(selectedSupply)
    : null;

  return (
    <div className="space-y-6">
      {/* Header Editorial Gelap */}
      <header className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-4 py-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-7">
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Pesanan &amp; Pasokan
        </h1>

        <button
          type="button"
          onClick={() => reload(Boolean(activeData))}
          disabled={loading || refreshing}
          className="inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 min-[380px]:w-auto sm:self-auto"
        >
          {(loading || refreshing) && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>{refreshing ? "Memuat Ulang..." : "Muat Ulang"}</span>
        </button>
      </header>

      {/* Panel Kontrol Filter & Tab */}
      <section
        aria-label="Kontrol tab dan filter pengawasan"
        className="surface-panel space-y-4 p-4 sm:p-6"
      >
        <TabNavigation
          tabs={[
            {
              id: "B2C",
              label: "Pesanan B2C",
            },
            {
              id: "B2B",
              label: "Pasokan B2B",
            },
          ]}
          activeTab={activeTab}
          onChange={handleTabChange}
        />

        {activeTab === "B2B" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={supplyType === "DIRECT"}
              onClick={() => handleSupplyTypeChange("DIRECT")}
              className={`inline-flex min-h-10 items-center justify-center rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                supplyType === "DIRECT"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-surface text-muted-foreground hover:bg-surface-container hover:text-foreground"
              }`}
            >
              Stok Langsung
            </button>
            <button
              type="button"
              aria-pressed={supplyType === "PREORDER"}
              onClick={() => handleSupplyTypeChange("PREORDER")}
              className={`inline-flex min-h-10 items-center justify-center rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                supplyType === "PREORDER"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-surface text-muted-foreground hover:bg-surface-container hover:text-foreground"
              }`}
            >
              Pre-Order Panen
            </button>
          </div>
        )}

        <div className="space-y-3">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={
              activeTab === "B2C"
                ? "Cari nomor pesanan, pelanggan, atau produk..."
                : "Cari bunga, supplier, florist, atau resi..."
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterBar
              filters={activeFilters}
              activeFilter={statusFilter}
              onChange={(nextStatus) => {
                if (nextStatus === statusFilter && page === 1) return;
                if (activeTab === "B2C") {
                  setB2cData(null);
                } else {
                  setB2bData(null);
                }
                setLoading(true);
                setStatusFilter(nextStatus);
                setPage(1);
              }}
            />

            <div className="flex flex-wrap items-center gap-2">
              {!loading && currentAnomalyCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2.5 py-1 text-xs font-medium tabular-nums text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{currentAnomalyCount} anomali di halaman ini</span>
                </span>
              )}
              <button
                type="button"
                aria-pressed={anomalyOnly}
                onClick={() => {
                  if (activeTab === "B2C") {
                    setB2cData(null);
                  } else {
                    setB2bData(null);
                  }
                  setLoading(true);
                  setAnomalyOnly((prev) => !prev);
                  setPage(1);
                }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  anomalyOnly
                    ? "border-warning/40 bg-warning/15 text-warning"
                    : "border-border bg-surface text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Anomali Saja</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {error && activeData && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-error/30 bg-error/5 px-4 py-3 text-sm text-error"
        >
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            onClick={() => reload(true)}
            className="shrink-0 text-xs font-semibold underline"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Area Konten Utama */}
      {loading && !activeData ? (
        <div className="surface-panel py-14">
          <LoadingSpinner
            message={
              activeTab === "B2C"
                ? "Memuat pesanan B2C..."
                : "Memuat pasokan B2B..."
            }
          />
        </div>
      ) : error && !activeData ? (
        <ErrorState error={error} onRetry={() => reload(false)} />
      ) : activeTab === "B2C" ? (
        !b2cData || b2cData.orders.length === 0 ? (
          <EmptyState
            title="Belum ada pesanan B2C"
            description="Ubah filter status atau kata kunci pencarian."
          />
        ) : (
          <section className="space-y-4">
            {/* Tabel Desktop B2C */}
            <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel pengawasan pesanan B2C"
                className="overflow-x-auto overscroll-x-contain"
              >
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="border-b border-border bg-surface-container-low text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-4 py-3.5">
                        Pesanan
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Pelanggan
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Florist &amp; Item
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Pembayaran
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Pengiriman
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Total
                      </th>
                      <th scope="col" className="px-4 py-3.5 text-right">
                        Detail
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-surface">
                    {b2cData.orders.map((order) => (
                      <tr
                        key={order.id}
                        className="transition-colors hover:bg-surface-dim"
                      >
                        <td className="px-4 py-3.5 align-top">
                          <div className="break-all font-semibold text-foreground">
                            {order.orderNumber}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {renderStatusBadge(order.status)}
                            {order.isPreorder && (
                              <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                                Pre-Order
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            <time
                              dateTime={order.createdAt}
                              className="tabular-nums"
                            >
                              {formatDateTime(order.createdAt)}
                            </time>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="break-words font-medium text-foreground">
                            {order.customer.name}
                          </div>
                          <div className="break-all text-xs text-muted-foreground">
                            {order.customer.maskedEmail}
                          </div>
                          {order.customer.maskedPhone && (
                            <div className="text-xs tabular-nums text-muted-foreground">
                              {order.customer.maskedPhone}
                            </div>
                          )}
                          {order.destination && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              {order.destination.city},{" "}
                              {order.destination.province}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="break-words font-medium text-foreground">
                            {order.items[0]?.floristName || "-"}
                          </div>
                          <div className="mt-0.5 break-words text-xs text-muted-foreground">
                            <span className="tabular-nums">
                              {order.items.length}
                            </span>{" "}
                            item produk
                            {order.items[0]
                              ? ` · ${order.items[0].productName}`
                              : ""}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {order.payment ? (
                            <div className="space-y-1">
                              {renderStatusBadge(order.payment.status)}
                              <div className="text-xs text-muted-foreground">
                                {order.payment.method}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Belum dibayar
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {order.shipment ? (
                            <div className="space-y-1">
                              {renderStatusBadge(order.shipment.status)}
                              <div className="text-xs font-medium uppercase text-foreground">
                                {order.shipment.courier}
                                {order.shipment.service
                                  ? ` (${order.shipment.service})`
                                  : ""}
                              </div>
                              <div className="break-all text-xs tabular-nums text-muted-foreground">
                                Resi: {order.shipment.trackingNumber || "-"}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Belum dijadwalkan
                            </span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 align-top">
                          <div className="font-semibold tabular-nums text-foreground">
                            {formatRupiah(order.totalAmount)}
                          </div>
                          {order.reconciliation.hasAnomaly ? (
                            <span
                              title={
                                order.reconciliation.anomalyNote ?? undefined
                              }
                              className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-warning"
                                aria-hidden="true"
                              />
                              Anomali
                            </span>
                          ) : (
                            <span className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-success">
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-success"
                                aria-hidden="true"
                              />
                              Sinkron
                            </span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-surface-container-low px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Kartu Mobile B2C */}
            <div className="space-y-3 md:hidden">
              {b2cData.orders.map((order) => (
                <article key={order.id} className="surface-panel space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-all font-semibold text-foreground">
                        {order.orderNumber}
                      </p>
                      <p className="mt-0.5 break-words text-xs text-muted-foreground">
                        {order.customer.name}{" "}
                        <span className="break-all">
                          ({order.customer.maskedEmail})
                        </span>
                      </p>
                    </div>
                    <div className="shrink-0">
                      {renderStatusBadge(order.status)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <time
                      dateTime={order.createdAt}
                      className="text-xs tabular-nums text-muted-foreground"
                    >
                      {formatDateTime(order.createdAt)}
                    </time>
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatRupiah(order.totalAmount)}
                    </span>
                  </div>
                  {order.reconciliation.hasAnomaly && (
                    <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 break-words">
                        {order.reconciliation.anomalyNote}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(order)}
                    className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                  >
                    Detail
                  </button>
                </article>
              ))}
            </div>
          </section>
        )
      ) : !b2bData || b2bData.items.length === 0 ? (
        <EmptyState
          title="Belum ada data pasokan B2B"
          description="Ubah filter status atau kata kunci pencarian."
        />
      ) : (
        <section className="space-y-4">
          {/* Tabel Desktop B2B */}
          <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel pengawasan pasokan B2B"
              className="overflow-x-auto overscroll-x-contain"
            >
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-border bg-surface-container-low text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3.5">
                      Komoditas
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Supplier
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Florist
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Pembayaran
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Pengiriman
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Total
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      Detail
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {b2bData.items.map((item) => (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-surface-dim"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="break-words font-semibold text-foreground">
                          {item.flowerName}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          <span className="tabular-nums">{item.quantity}</span>{" "}
                          {item.unit}
                          {item.variety ? ` · ${item.variety}` : ""}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {renderStatusBadge(item.status)}
                        </div>
                        {item.harvestDate && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            Panen:{" "}
                            <time
                              dateTime={item.harvestDate}
                              className="tabular-nums"
                            >
                              {formatDate(item.harvestDate)}
                            </time>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="break-words font-medium text-foreground">
                          {item.supplier.name}
                        </div>
                        <div className="break-all text-xs text-muted-foreground">
                          {item.supplier.maskedEmail}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="break-words font-medium text-foreground">
                          {item.florist.name}
                        </div>
                        <div className="break-all text-xs text-muted-foreground">
                          {item.florist.maskedEmail}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="text-xs font-semibold text-foreground">
                          {item.paymentSummary.stage === "FULL_PAID"
                            ? "Lunas Penuh"
                            : item.paymentSummary.stage === "DEPOSIT_PAID"
                              ? "DP Terbayar"
                              : item.paymentSummary.stage === "CANCELLED"
                                ? "Dibatalkan"
                                : "Belum Lunas"}
                        </div>
                        {item.type === "PREORDER" &&
                          item.paymentSummary.depositAmount !== null && (
                            <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                              DP: {formatRupiah(item.paymentSummary.depositAmount)}
                            </div>
                          )}
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          Bukti:{" "}
                          {item.paymentSummary.hasPaymentProof ? "Ada" : "Belum"}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {item.shipment.courier ||
                        item.shipment.trackingNumber ? (
                          <div className="space-y-0.5 text-xs">
                            <div className="font-medium uppercase text-foreground">
                              {item.shipment.courier || "Kurir"}{" "}
                              {item.shipment.service
                                ? `(${item.shipment.service})`
                                : ""}
                            </div>
                            <div className="break-all tabular-nums text-muted-foreground">
                              Resi: {item.shipment.trackingNumber || "-"}
                            </div>
                          </div>
                        ) : item.selectedCourier ? (
                          <div className="space-y-0.5 text-xs">
                            <div className="font-medium text-foreground">
                              Pilihan Florist:{" "}
                              <span className="uppercase">
                                {item.selectedCourier}
                                {item.selectedService
                                  ? ` (${item.selectedService})`
                                  : ""}
                              </span>
                            </div>
                            {item.quotedShippingCost != null && (
                              <div className="tabular-nums text-muted-foreground">
                                Ongkir: {formatRupiah(item.quotedShippingCost)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Belum ada resi
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 align-top">
                        <div className="font-semibold tabular-nums text-foreground">
                          {formatRupiah(item.totalPrice)}
                        </div>
                        {item.reconciliation.hasAnomaly ? (
                          <span
                            title={item.reconciliation.anomalyNote ?? undefined}
                            className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-warning"
                              aria-hidden="true"
                            />
                            Anomali
                          </span>
                        ) : (
                          <span className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-success">
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-success"
                              aria-hidden="true"
                            />
                            Sinkron
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() => setSelectedSupply(item)}
                          className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-surface-container-low px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Kartu Mobile B2B */}
          <div className="space-y-3 md:hidden">
            {b2bData.items.map((item) => (
              <article key={item.id} className="surface-panel space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold text-foreground">
                      {item.flowerName}
                    </p>
                    <p className="mt-0.5 break-words text-xs text-muted-foreground">
                      {item.supplier.name} → {item.florist.name}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {renderStatusBadge(item.status)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="tabular-nums text-muted-foreground">
                    {item.quantity} {item.unit}
                  </span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatRupiah(item.totalPrice)}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {item.shipment.courier || item.shipment.trackingNumber ? (
                    <span>
                      Kurir:{" "}
                      <span className="font-medium uppercase text-foreground">
                        {item.shipment.courier || "Kurir"}
                        {item.shipment.service
                          ? ` (${item.shipment.service})`
                          : ""}
                      </span>{" "}
                      · Resi:{" "}
                      <span className="tabular-nums">
                        {item.shipment.trackingNumber || "-"}
                      </span>
                    </span>
                  ) : item.selectedCourier ? (
                    <span>
                      Pilihan Florist:{" "}
                      <span className="font-medium uppercase text-foreground">
                        {item.selectedCourier}
                        {item.selectedService
                          ? ` (${item.selectedService})`
                          : ""}
                      </span>
                      {item.quotedShippingCost != null && (
                        <span className="tabular-nums">
                          {" "}
                          · Ongkir {formatRupiah(item.quotedShippingCost)}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span>Belum ada resi</span>
                  )}
                </div>
                {item.reconciliation.hasAnomaly && (
                  <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">
                      {item.reconciliation.anomalyNote}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSupply(item)}
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  Detail
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Paginasi */}
      {activePagination && activePagination.totalPages > 1 && (
        <div className="surface-panel flex flex-col items-center justify-between gap-3 p-4 text-center sm:flex-row sm:gap-4 sm:p-6 sm:text-left">
          <p className="text-xs tabular-nums text-muted-foreground">
            Menampilkan halaman {activePagination.page} dari{" "}
            {activePagination.totalPages} ({activePagination.total} total data)
          </p>
          <Pagination
            currentPage={activePagination.page}
            totalPages={activePagination.totalPages}
            disabled={loading || refreshing}
            onPageChange={(nextPage) => {
              if (nextPage === page) return;
              if (activeTab === "B2C") {
                setB2cData(null);
              } else {
                setB2bData(null);
              }
              setLoading(true);
              setPage(nextPage);
            }}
          />
        </div>
      )}

      {/* Modal Detail Observasi Pesanan B2C */}
      <Modal
        isOpen={selectedOrder !== null}
        onClose={() => setSelectedOrder(null)}
        headerVariant="dark"
        bodyClassName="bg-background"
        size="lg"
        title={selectedOrder ? selectedOrder.orderNumber : ""}
        subtitle={
          selectedOrder
            ? `Dibuat ${formatDateTime(selectedOrder.createdAt)}`
            : undefined
        }
        headerContent={
          selectedOrder &&
          selectedOrderProgress &&
          !selectedOrderProgress.isCancelled ? (
            <TrackingProgressTrack
              steps={B2C_TRACKING_STEPS}
              activeStepIndex={selectedOrderProgress.activeStepIndex}
              isCompletedAll={selectedOrderProgress.isCompletedAll}
              ariaLabel="Tahapan pesanan B2C"
            />
          ) : undefined
        }
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Mode Pantau (Baca-Saja)
            </span>
            <button
              type="button"
              onClick={() => setSelectedOrder(null)}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low sm:w-auto"
            >
              Tutup
            </button>
          </div>
        }
      >
        {selectedOrder && (
          <div className="space-y-4 text-sm">
            {/* Banner Rekonsiliasi */}
            <div
              className={`flex items-start gap-3 rounded-md border p-3.5 ${
                selectedOrder.reconciliation.hasAnomaly
                  ? "border-warning/30 bg-warning/10 text-warning"
                  : "border-success/25 bg-success/10 text-success"
              }`}
            >
              {selectedOrder.reconciliation.hasAnomaly && (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {selectedOrder.reconciliation.hasAnomaly
                    ? "Anomali Rekonsiliasi"
                    : "Data Sinkron"}
                </p>
                {selectedOrder.reconciliation.anomalyNote && (
                  <p className="mt-0.5 break-words text-xs">
                    {selectedOrder.reconciliation.anomalyNote}
                  </p>
                )}
                {selectedOrder.reconciliation.hasAnomaly && (
                  <Link
                    href={`/admin/audit-logs?entity=Order&entityId=${encodeURIComponent(selectedOrder.id)}`}
                    className="mt-2 inline-flex items-center text-xs font-semibold underline underline-offset-2 hover:opacity-80"
                  >
                    Lihat Riwayat Aktivitas →
                  </Link>
                )}
              </div>
            </div>

            {/* Informasi Pelanggan & Destinasi */}
            <dl className="grid grid-cols-1 gap-4 rounded-md border border-border bg-card p-4 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase text-muted-foreground">
                  Pelanggan
                </dt>
                <dd className="mt-1 break-words font-medium text-foreground">
                  {selectedOrder.customer.name}
                </dd>
                <dd className="break-all text-xs text-muted-foreground">
                  {selectedOrder.customer.maskedEmail}
                </dd>
                <dd className="text-xs tabular-nums text-muted-foreground">
                  {selectedOrder.customer.maskedPhone || "-"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase text-muted-foreground">
                  Tujuan
                </dt>
                <dd className="mt-1 break-words font-medium text-foreground">
                  {selectedOrder.destination
                    ? `${selectedOrder.destination.city}, ${selectedOrder.destination.province}`
                    : "-"}
                </dd>
              </div>
            </dl>

            {/* Daftar Produk */}
            <div className="space-y-2 rounded-md border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                Produk ({selectedOrder.items.length})
              </p>
              <div className="divide-y divide-border">
                {selectedOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-start justify-between gap-2 py-2.5 sm:flex-nowrap sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium text-foreground">
                        {item.productName}
                      </p>
                      <p className="break-words text-xs tabular-nums text-muted-foreground">
                        {item.floristName} · {item.quantity} ×{" "}
                        {formatRupiah(item.price)}
                      </p>
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums text-foreground">
                      {formatRupiah(item.subtotal)}
                    </p>
                  </div>
                ))}
              </div>
              <dl className="space-y-1 border-t border-border pt-2.5 text-xs tabular-nums">
                <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                  <dt>Subtotal</dt>
                  <dd className="shrink-0">{formatRupiah(selectedOrder.subtotal)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                  <dt>Ongkos Kirim</dt>
                  <dd className="shrink-0">{formatRupiah(selectedOrder.shippingCost)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                  <dt>Diskon Kupon</dt>
                  <dd className="shrink-0">-{formatRupiah(selectedOrder.discount)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 pt-1.5 text-sm font-bold text-foreground">
                  <dt>Total</dt>
                  <dd className="shrink-0">{formatRupiah(selectedOrder.totalAmount)}</dd>
                </div>
              </dl>
            </div>

            {/* Pembayaran & Pengiriman */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-2 rounded-md border border-border bg-card p-4">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Pembayaran
                </p>
                {selectedOrder.payment ? (
                  <div className="space-y-1 text-xs">
                    <div>{renderStatusBadge(selectedOrder.payment.status)}</div>
                    <p className="break-words text-foreground">
                      Metode: {selectedOrder.payment.method}
                    </p>
                    <p className="text-muted-foreground">
                      Dibayar:{" "}
                      {selectedOrder.payment.paidAt ? (
                        <time
                          dateTime={selectedOrder.payment.paidAt}
                          className="tabular-nums"
                        >
                          {formatDateTime(selectedOrder.payment.paidAt)}
                        </time>
                      ) : (
                        "-"
                      )}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Belum dibayar.</p>
                )}
              </div>

              <div className="min-w-0 space-y-2 rounded-md border border-border bg-card p-4">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Pengiriman
                </p>
                {selectedOrder.shipment ? (
                  <div className="space-y-1 text-xs">
                    <div>{renderStatusBadge(selectedOrder.shipment.status)}</div>
                    <p className="break-words uppercase text-foreground">
                      {selectedOrder.shipment.courier}{" "}
                      {selectedOrder.shipment.service || ""}
                    </p>
                    <p className="break-all tabular-nums text-muted-foreground">
                      Resi: {selectedOrder.shipment.trackingNumber || "-"}
                    </p>
                    <p className="text-muted-foreground">
                      Booking Kurir:{" "}
                      {selectedOrder.shipment.hasBiteshipOrder
                        ? "Aktif"
                        : "Belum"}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Belum dijadwalkan.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Detail Observasi Pasokan B2B */}
      <Modal
        isOpen={selectedSupply !== null}
        onClose={() => setSelectedSupply(null)}
        headerVariant="dark"
        bodyClassName="bg-background"
        size="lg"
        title={selectedSupply ? selectedSupply.flowerName : ""}
        subtitle={
          selectedSupply
            ? `${selectedSupply.supplier.name} → ${selectedSupply.florist.name}`
            : undefined
        }
        headerContent={
          selectedSupply &&
          selectedSupplyProgress &&
          !selectedSupplyProgress.isCancelled ? (
            <TrackingProgressTrack
              steps={selectedSupplyProgress.steps}
              activeStepIndex={selectedSupplyProgress.activeStepIndex}
              isCompletedAll={selectedSupplyProgress.isCompletedAll}
              ariaLabel="Tahapan pasokan B2B"
            />
          ) : undefined
        }
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Mode Pantau (Baca-Saja)
            </span>
            <button
              type="button"
              onClick={() => setSelectedSupply(null)}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low sm:w-auto"
            >
              Tutup
            </button>
          </div>
        }
      >
        {selectedSupply && (
          <div className="space-y-4 text-sm">
            <div
              className={`flex items-start gap-3 rounded-md border p-3.5 ${
                selectedSupply.reconciliation.hasAnomaly
                  ? "border-warning/30 bg-warning/10 text-warning"
                  : "border-success/25 bg-success/10 text-success"
              }`}
            >
              {selectedSupply.reconciliation.hasAnomaly && (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {selectedSupply.reconciliation.hasAnomaly
                    ? "Anomali Rekonsiliasi"
                    : "Data Sinkron"}
                </p>
                {selectedSupply.reconciliation.anomalyNote && (
                  <p className="mt-0.5 break-words text-xs">
                    {selectedSupply.reconciliation.anomalyNote}
                  </p>
                )}
                {selectedSupply.reconciliation.hasAnomaly && (
                  <Link
                    href={`/admin/audit-logs?entity=${
                      selectedSupply.type === "DIRECT"
                        ? "StockTransaction"
                        : "HarvestPreOrder"
                    }&entityId=${encodeURIComponent(selectedSupply.id)}`}
                    className="mt-2 inline-flex items-center text-xs font-semibold underline underline-offset-2 hover:opacity-80"
                  >
                    Lihat Riwayat Aktivitas →
                  </Link>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-4 rounded-md border border-border bg-card p-4 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase text-muted-foreground">
                  Supplier
                </dt>
                <dd className="mt-1 break-words font-medium text-foreground">
                  {selectedSupply.supplier.name}
                </dd>
                <dd className="break-all text-xs text-muted-foreground">
                  {selectedSupply.supplier.maskedEmail}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase text-muted-foreground">
                  Florist
                </dt>
                <dd className="mt-1 break-words font-medium text-foreground">
                  {selectedSupply.florist.name}
                </dd>
                <dd className="break-all text-xs text-muted-foreground">
                  {selectedSupply.florist.maskedEmail}
                </dd>
              </div>
            </dl>

            <dl className="space-y-2 rounded-md border border-border bg-card p-4 text-xs">
              <div className="pb-1 font-semibold uppercase text-muted-foreground">
                Komoditas &amp; Nilai
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <dt className="min-w-0 text-muted-foreground">Saluran</dt>
                <dd className="shrink-0 font-medium text-foreground">
                  {selectedSupply.type === "DIRECT"
                    ? "Stok Langsung"
                    : "Pre-Order Panen"}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <dt className="min-w-0 text-muted-foreground">Volume &amp; Harga</dt>
                <dd className="shrink-0 font-medium tabular-nums text-foreground">
                  {selectedSupply.quantity} {selectedSupply.unit} ×{" "}
                  {formatRupiah(selectedSupply.pricePerUnit)}
                </dd>
              </div>
              {selectedSupply.harvestDate && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <dt className="min-w-0 text-muted-foreground">Target Panen</dt>
                  <dd className="shrink-0 font-medium text-foreground">
                    <time
                      dateTime={selectedSupply.harvestDate}
                      className="tabular-nums"
                    >
                      {formatDate(selectedSupply.harvestDate)}
                    </time>
                  </dd>
                </div>
              )}
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-muted-foreground">
                <dt className="min-w-0">Subtotal Komoditas</dt>
                <dd className="shrink-0 font-medium tabular-nums text-foreground">
                  {formatRupiah(selectedSupply.totalPrice)}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-muted-foreground">
                <dt className="min-w-0 break-words">
                  Ongkir Dibayar Florist
                  {selectedSupply.selectedCourier &&
                  selectedSupply.selectedService
                    ? ` (${selectedSupply.selectedCourier.toUpperCase()} · ${selectedSupply.selectedService.toUpperCase()})`
                    : ""}
                </dt>
                <dd className="shrink-0 font-medium tabular-nums text-foreground">
                  {selectedSupply.quotedShippingCost != null
                    ? formatRupiah(selectedSupply.quotedShippingCost)
                    : "-"}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-border pt-2.5 text-sm font-bold text-foreground">
                <dt className="min-w-0">Total Dibayar Florist</dt>
                <dd className="shrink-0 tabular-nums">
                  {formatRupiah(
                    selectedSupply.totalPrice +
                      (selectedSupply.quotedShippingCost ?? 0),
                  )}
                </dd>
              </div>
              {selectedSupply.shippingCost != null && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-1 text-muted-foreground">
                  <dt className="min-w-0 break-words">Ongkir Aktual Kurir</dt>
                  <dd className="shrink-0 font-medium tabular-nums text-foreground">
                    {formatRupiah(selectedSupply.shippingCost)}
                  </dd>
                </div>
              )}
            </dl>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5 rounded-md border border-border bg-card p-4 text-xs">
                <p className="font-semibold uppercase text-muted-foreground">
                  Pembayaran
                </p>
                <div>{renderStatusBadge(selectedSupply.status)}</div>
                {selectedSupply.paymentSummary.depositAmount !== null && (
                  <p className="break-words tabular-nums text-foreground">
                    DP:{" "}
                    {formatRupiah(selectedSupply.paymentSummary.depositAmount)}{" "}
                    (
                    {selectedSupply.paymentSummary.depositPaidAt
                      ? formatDateTime(
                          selectedSupply.paymentSummary.depositPaidAt,
                        )
                      : "Belum dibayar"}
                    )
                  </p>
                )}
                {selectedSupply.paymentSummary.remainingAmount !== null && (
                  <p className="break-words tabular-nums text-foreground">
                    Sisa:{" "}
                    {formatRupiah(
                      selectedSupply.paymentSummary.remainingAmount,
                    )}
                    {selectedSupply.quotedShippingCost &&
                    selectedSupply.quotedShippingCost > 0
                      ? " + ongkir"
                      : ""}{" "}
                    (
                    {selectedSupply.paymentSummary.finalPaidAt
                      ? formatDateTime(
                          selectedSupply.paymentSummary.finalPaidAt,
                        )
                      : "Belum dibayar"}
                    )
                  </p>
                )}
                <p className="text-muted-foreground">
                  Bukti:{" "}
                  {selectedSupply.paymentSummary.hasPaymentProof
                    ? "Tercatat"
                    : "Belum ada"}
                </p>
              </div>

              <div className="min-w-0 space-y-1.5 rounded-md border border-border bg-card p-4 text-xs">
                <p className="font-semibold uppercase text-muted-foreground">
                  Pengiriman
                </p>
                {selectedSupply.selectedCourier && (
                  <p className="break-words uppercase text-muted-foreground">
                    Pilihan Florist: {selectedSupply.selectedCourier}
                    {selectedSupply.selectedService
                      ? ` (${selectedSupply.selectedService})`
                      : ""}
                  </p>
                )}
                <p className="break-words uppercase text-foreground">
                  Kurir: {selectedSupply.shipment.courier || "-"}{" "}
                  {selectedSupply.shipment.service
                    ? `(${selectedSupply.shipment.service})`
                    : ""}
                </p>
                <p className="break-all tabular-nums text-muted-foreground">
                  Resi: {selectedSupply.shipment.trackingNumber || "-"}
                </p>
                <p className="text-muted-foreground">
                  Booking Kurir:{" "}
                  {selectedSupply.shipment.hasBiteshipOrder ? "Aktif" : "Belum"}
                </p>
                <p className="tabular-nums text-muted-foreground">
                  Dikirim: {formatDateTime(selectedSupply.shipment.shippedAt)}
                </p>
                <p className="tabular-nums text-muted-foreground">
                  Diterima:{" "}
                  {formatDateTime(selectedSupply.shipment.deliveredAt)}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function AdminOrdersMonitoringPage() {
  return (
    <Suspense
      fallback={
        <div className="surface-panel py-14">
          <LoadingSpinner message="Memuat pesanan & pasokan..." />
        </div>
      }
    >
      <AdminOrdersMonitoringContent />
    </Suspense>
  );
}
