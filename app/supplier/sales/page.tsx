"use client";

import { useEffect, useState, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import Modal from "@/components/forms/Modal";
import { getAllSupplierSales, StockTransactionItem } from "@/lib/api/supplier";
import StatusBadge from "@/components/ui/StatusBadge";
import SupplierDeliveryStatus from "@/components/ui/SupplierDeliveryStatus";
import ShipmentTrackingModal from "@/components/ui/ShipmentTrackingModal";
import {
  formatRupiah,
  formatDate,
  formatDateTime,
  formatDirectSaleOrderNumber,
} from "@/lib/utils/formatters";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import ErrorState from "@/components/ui/ErrorState";
import EmptyState from "@/components/ui/EmptyState";
import FilterBar from "@/components/ui/FilterBar";
import SearchInput from "@/components/ui/SearchInput";
import Pagination from "@/components/ui/Pagination";

const ITEMS_PER_PAGE = 10;

export default function SupplierSalesPage() {
  const [sales, setSales] = useState<StockTransactionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filter & Pencarian & Paginasi
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  // Modal rincian & pelacakan pesanan
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedSale, setSelectedSale] = useState<StockTransactionItem | null>(
    null,
  );
  const [trackingSale, setTrackingSale] = useState<StockTransactionItem | null>(
    null,
  );

  // Ambil seluruh riwayat penjualan dari backend
  const fetchSales = async (silent = false) => {
    try {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      const res = await getAllSupplierSales();
      setSales(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memuat riwayat transaksi penjualan",
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => fetchSales());
  }, []);

  // Ringkasan KPI
  const summaryStats = useMemo(() => {
    const total = sales.length;
    const needsWaybillCount = sales.filter(
      (s) => s.status === "PAID" && !s.biteshipOrderId,
    ).length;
    const awaitingCourierCount = sales.filter(
      (s) => s.status === "PAID" && Boolean(s.biteshipOrderId),
    ).length;
    const shippedCount = sales.filter((s) => s.status === "SHIPPED").length;
    const deliveredCount = sales.filter((s) => s.status === "DELIVERED").length;
    return {
      total,
      needsWaybillCount,
      awaitingCourierCount,
      shippedCount,
      deliveredCount,
    };
  }, [sales]);

  // Filter data berdasarkan pencarian dan kategori status
  const filteredSales = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    const normalizedOrderKeyword = keyword.replace(/^(#|so-|sl-)/, "");
    return sales.filter((sale) => {
      if (activeFilter === "NEED_WAYBILL") {
        if (!(sale.status === "PAID" && !sale.biteshipOrderId)) return false;
      } else if (activeFilter === "AWAITING_COURIER") {
        if (!(sale.status === "PAID" && Boolean(sale.biteshipOrderId))) {
          return false;
        }
      } else if (activeFilter !== "ALL" && sale.status !== activeFilter) {
        return false;
      }
      if (!keyword) return true;
      const orderNumberLower = formatDirectSaleOrderNumber(sale.id).toLowerCase();
      return (
        orderNumberLower.includes(keyword) ||
        sale.id.toLowerCase().includes(keyword) ||
        (normalizedOrderKeyword.length > 0 &&
          (orderNumberLower.includes(normalizedOrderKeyword) ||
            sale.id.toLowerCase().includes(normalizedOrderKeyword))) ||
        sale.florist.name.toLowerCase().includes(keyword) ||
        sale.florist.email.toLowerCase().includes(keyword) ||
        sale.stock.name.toLowerCase().includes(keyword) ||
        (sale.stock.variety?.toLowerCase().includes(keyword) ?? false)
      );
    });
  }, [sales, searchQuery, activeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSales.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedSales = useMemo(() => {
    const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredSales.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredSales, safePage]);

  // Konfigurasi opsi FilterBar
  const filterOptions = [
    { id: "ALL", label: "Semua", count: sales.length },
    {
      id: "PENDING",
      label: "Menunggu Pembayaran",
      count: sales.filter((s) => s.status === "PENDING").length,
    },
    {
      id: "NEED_WAYBILL",
      label: "Perlu Resi",
      count: summaryStats.needsWaybillCount,
    },
    {
      id: "AWAITING_COURIER",
      label: "Menunggu Kurir",
      count: summaryStats.awaitingCourierCount,
    },
    {
      id: "SHIPPED",
      label: "Dalam Pengiriman",
      count: summaryStats.shippedCount,
    },
    {
      id: "DELIVERED",
      label: "Selesai",
      count: summaryStats.deliveredCount,
    },
    {
      id: "CANCELLED",
      label: "Dibatalkan",
      count: sales.filter((s) => s.status === "CANCELLED").length,
    },
  ];

  const handleOpenModal = (sale: StockTransactionItem) => {
    setSelectedSale(sale);
    setIsModalOpen(true);
  };

  if (isLoading) {
    return <LoadingSpinner message="Memuat data riwayat penjualan stok..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Riwayat Penjualan Gagal Dimuat"
        error={error}
        onRetry={() => void fetchSales()}
      />
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Header Editorial Gelap */}
      <div className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Penjualan Stok
          </h1>
          <p className="mt-1.5 text-sm text-white/65 tabular-nums">
            {summaryStats.total} transaksi · {summaryStats.needsWaybillCount} perlu resi · {summaryStats.awaitingCourierCount} menunggu kurir
          </p>
        </div>
        <button
          type="button"
          disabled={isRefreshing}
          onClick={() => void fetchSales(true)}
          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-5 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 sm:w-auto"
        >
          {isRefreshing && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>Segarkan</span>
        </button>
      </div>

      {/* Ringkasan KPI 5-sel */}
      <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-5">
        <div className="min-w-0 border-b border-r border-border p-4 sm:p-5 lg:border-b-0">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Total Transaksi
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
            {summaryStats.total}
          </p>
        </div>
        <div className="min-w-0 border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Perlu Resi
          </p>
          <p
            className={`mt-2 break-words text-2xl font-bold tabular-nums sm:text-3xl ${
              summaryStats.needsWaybillCount > 0
                ? "text-warning"
                : "text-foreground"
            }`}
          >
            {summaryStats.needsWaybillCount}
          </p>
        </div>
        <div className="min-w-0 border-b border-r border-border p-4 sm:p-5 lg:border-b-0">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Menunggu Kurir
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-primary sm:text-3xl">
            {summaryStats.awaitingCourierCount}
          </p>
        </div>
        <div className="min-w-0 border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Dalam Pengiriman
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-primary sm:text-3xl">
            {summaryStats.shippedCount}
          </p>
        </div>
        <div className="col-span-2 min-w-0 p-4 sm:p-5 lg:col-span-1">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Selesai
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-success sm:text-3xl">
            {summaryStats.deliveredCount}
          </p>
        </div>
      </div>

      {/* Bar Pencarian & Filter Kategori Status */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            value={searchQuery}
            onChange={(value) => {
              setSearchQuery(value);
              setCurrentPage(1);
            }}
            placeholder="Cari nomor order, florist, atau bunga..."
            className="w-full sm:max-w-md"
          />
          {filteredSales.length > 0 && (
            <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
              Menampilkan {(safePage - 1) * ITEMS_PER_PAGE + 1}-
              {Math.min(safePage * ITEMS_PER_PAGE, filteredSales.length)} dari{" "}
              {filteredSales.length} transaksi
            </p>
          )}
        </div>
        <FilterBar
          filters={filterOptions}
          activeFilter={activeFilter}
          onChange={(filterId) => {
            setActiveFilter(filterId);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* Tabel Riwayat Penjualan */}
      {filteredSales.length === 0 ? (
        <EmptyState
          title={
            searchQuery || activeFilter !== "ALL"
              ? "Tidak ada transaksi yang cocok"
              : "Belum ada transaksi penjualan"
          }
          description={
            searchQuery || activeFilter !== "ALL"
              ? "Ubah kata kunci atau filter status."
              : "Transaksi pembelian stok dari florist akan tampil di sini."
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Kartu Penjualan Mobile (< md) */}
          <div className="space-y-3 md:hidden">
            {paginatedSales.map((sale) => {
              const unit = sale.stock.unit || "tangkai";
              return (
                <article
                  key={sale.id}
                  className="space-y-3 rounded-2xl border border-border bg-surface p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-foreground">
                        {formatDirectSaleOrderNumber(sale.id)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <time dateTime={sale.createdAt} className="tabular-nums">
                          {formatDate(sale.createdAt)}
                        </time>
                      </p>
                    </div>
                    <div className="min-w-0 [&_p]:break-all">
                      {sale.biteshipOrderId ? (
                        <SupplierDeliveryStatus
                          status={sale.status}
                          booked
                        />
                      ) : sale.status === "PAID" ? (
                        <span className="inline-flex items-center rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                          Lunas · Perlu Resi
                        </span>
                      ) : (
                        <StatusBadge
                          status={sale.status}
                          variant="shipment"
                          size="sm"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 border-t border-border pt-3">
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-container-low">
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
                      <p className="break-words text-sm font-semibold text-foreground">
                        {sale.stock.name}
                      </p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {sale.quantity.toLocaleString("id-ID")} {unit} (
                        {formatRupiah(sale.pricePerUnit)} / {unit})
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1 rounded-xl bg-surface-container-lowest p-3 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="shrink-0 text-muted-foreground">Florist</span>
                      <span className="min-w-0 break-words text-right font-semibold text-foreground">
                        {sale.florist.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="shrink-0 text-muted-foreground">Email</span>
                      <span className="min-w-0 break-all text-right text-muted-foreground">
                        {sale.florist.email}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-t border-border pt-1.5">
                      <span className="shrink-0 text-muted-foreground">Total Tagihan</span>
                      <span className="text-sm font-bold tabular-nums text-foreground">
                        {formatRupiah(sale.totalPrice)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    {sale.status === "PAID" && !sale.biteshipOrderId && (
                      <Link
                        href={`/supplier/shipments?tab=ready&orderId=${sale.id}`}
                        className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        Atur Pengiriman
                      </Link>
                    )}
                    {sale.biteshipOrderId && (
                      <button
                        type="button"
                        onClick={() => setTrackingSale(sale)}
                        className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-primary/20 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                      >
                        Lacak
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenModal(sale)}
                      className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container"
                    >
                      Rincian
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Tabel Penjualan Desktop (>= md) */}
          <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
            <div
              role="region"
              aria-label="Tabel penjualan stok"
              className="overflow-x-auto overscroll-x-contain"
            >
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-container-lowest text-xs font-medium uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      ID &amp; Tanggal
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Florist
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Bunga Dipesan
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Total Tagihan
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right lg:px-6 lg:py-4">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedSales.map((sale) => {
                    const unit = sale.stock.unit || "tangkai";
                    return (
                      <tr
                        key={sale.id}
                        className="hover:bg-surface-container-lowest/50"
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 lg:px-6 lg:py-4">
                          <p className="font-mono text-xs font-bold text-foreground">
                            {formatDirectSaleOrderNumber(sale.id)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            <time dateTime={sale.createdAt} className="tabular-nums">
                              {formatDate(sale.createdAt)}
                            </time>
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 lg:px-6 lg:py-4">
                          <p className="font-semibold text-foreground">
                            {sale.florist.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {sale.florist.email}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 lg:px-6 lg:py-4">
                          <div className="flex items-center gap-3">
                            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-container-low">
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
                                {sale.quantity.toLocaleString("id-ID")} {unit} (
                                {formatRupiah(sale.pricePerUnit)} / {unit})
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-bold tabular-nums text-foreground lg:px-6 lg:py-4">
                          {formatRupiah(sale.totalPrice)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 lg:px-6 lg:py-4">
                          {sale.biteshipOrderId ? (
                            <SupplierDeliveryStatus
                              status={sale.status}
                              booked
                            />
                          ) : sale.status === "PAID" ? (
                            <span className="inline-flex items-center rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                              Lunas · Perlu Resi
                            </span>
                          ) : (
                            <StatusBadge
                              status={sale.status}
                              variant="shipment"
                              size="sm"
                            />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right lg:px-6 lg:py-4">
                          <div className="flex items-center justify-end gap-2">
                            {sale.status === "PAID" &&
                              !sale.biteshipOrderId && (
                                <Link
                                  href={`/supplier/shipments?tab=ready&orderId=${sale.id}`}
                                  className="inline-flex min-h-9 items-center justify-center rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                                >
                                  Atur Pengiriman
                                </Link>
                              )}
                            {sale.biteshipOrderId && (
                              <button
                                type="button"
                                onClick={() => setTrackingSale(sale)}
                                className="inline-flex min-h-9 items-center justify-center rounded-sm border border-primary/20 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                              >
                                Lacak
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenModal(sale)}
                              className="inline-flex min-h-9 items-center justify-center rounded-sm border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container"
                            >
                              Rincian
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            ariaLabel="Navigasi halaman penjualan stok"
          />
        </div>
      )}

      {/* Modal Rincian Transaksi */}
      <Modal
        isOpen={isModalOpen && Boolean(selectedSale)}
        onClose={() => setIsModalOpen(false)}
        size="sm"
        headerVariant="dark"
        title="Rincian Penjualan"
        subtitle={
          selectedSale ? formatDirectSaleOrderNumber(selectedSale.id) : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setIsModalOpen(false)}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
          >
            Tutup
          </button>
        }
      >
        {selectedSale && (
          <div className="space-y-4 text-sm">
            {/* Rincian Pemesan & Bunga */}
            <div className="space-y-2.5 rounded-xl bg-surface-container-low p-4 text-xs">
              <div className="flex items-center gap-3 border-b border-border pb-2.5">
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-surface">
                  {selectedSale.stock.image ? (
                    <Image
                      src={selectedSale.stock.image}
                      alt={selectedSale.stock.name}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-display text-xs font-semibold italic text-primary/50">
                      {selectedSale.stock.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="break-words font-bold text-foreground">
                    {selectedSale.stock.name}
                  </p>
                  <p className="break-words text-muted-foreground">
                    {selectedSale.stock.variety || "Standar"}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="shrink-0 text-muted-foreground">Florist</span>
                <span className="min-w-0 break-words text-right font-semibold text-foreground">
                  {selectedSale.florist.name}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="shrink-0 text-muted-foreground">Email</span>
                <span className="min-w-0 break-all text-right text-foreground">
                  {selectedSale.florist.email}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="shrink-0 text-muted-foreground">Jumlah</span>
                <span className="min-w-0 text-right font-semibold tabular-nums text-foreground">
                  {selectedSale.quantity.toLocaleString("id-ID")}{" "}
                  {selectedSale.stock.unit || "tangkai"}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="shrink-0 text-muted-foreground">Waktu</span>
                <span className="min-w-0 text-right tabular-nums text-foreground">
                  <time dateTime={selectedSale.createdAt}>
                    {formatDateTime(selectedSale.createdAt)}
                  </time>
                </span>
              </div>
              {(selectedSale.selectedCourier || selectedSale.selectedService) && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">
                    Kurir Pilihan Florist
                  </span>
                  <span className="min-w-0 break-words text-right font-semibold uppercase text-foreground">
                    {[selectedSale.selectedCourier, selectedSale.selectedService]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              )}
              {selectedSale.quotedShippingCost != null &&
                selectedSale.quotedShippingCost > 0 && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="shrink-0 text-muted-foreground">
                      Ongkir Dibayar
                    </span>
                    <span className="min-w-0 text-right font-semibold tabular-nums text-foreground">
                      {formatRupiah(selectedSale.quotedShippingCost)}
                    </span>
                  </div>
                )}
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-border pt-2.5 text-sm font-bold text-foreground">
                <span className="shrink-0">Total</span>
                <span className="min-w-0 break-words text-right tabular-nums text-foreground">
                  {formatRupiah(selectedSale.totalPrice)}
                </span>
              </div>
            </div>

            {selectedSale.status === "PENDING" && (
              <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                Menunggu pembayaran florist sebelum pengiriman dapat diproses.
              </p>
            )}

            {selectedSale.biteshipOrderId && (
              <div className="space-y-3 rounded-xl border border-border bg-surface-container-low p-4">
                <div className="min-w-0 [&_p]:break-all">
                  <SupplierDeliveryStatus
                    status={selectedSale.status}
                    booked={true}
                    courier={selectedSale.courier}
                    trackingNumber={selectedSale.trackingNumber}
                    bookedAt={selectedSale.shippedAt}
                    deliveredAt={selectedSale.deliveredAt}
                  />
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => {
                      const saleToTrack = selectedSale;
                      setIsModalOpen(false);
                      setTrackingSale(saleToTrack);
                    }}
                    className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    Lacak Pengiriman
                  </button>
                  <a
                    href={`/api/supplier/shipments/${selectedSale.id}/label`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-surface px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container"
                  >
                    Cetak Label
                  </a>
                </div>
              </div>
            )}

            {/* Arahkan ke menu Pengiriman saat status Lunas (PAID) */}
            {selectedSale.status === "PAID" && !selectedSale.biteshipOrderId && (
              <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <p className="font-medium text-foreground">
                  Pesanan lunas dan siap dibuatkan resi.
                </p>
                <Link
                  href={`/supplier/shipments?tab=ready&orderId=${selectedSale.id}`}
                  className="inline-flex min-h-10 w-full shrink-0 items-center justify-center rounded-sm bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
                >
                  Atur Pengiriman
                </Link>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Pelacakan Pengiriman Pasokan */}
      {trackingSale && (
        <ShipmentTrackingModal
          isOpen={Boolean(trackingSale)}
          onClose={() => setTrackingSale(null)}
          shipmentId={trackingSale.id}
          orderNumber={formatDirectSaleOrderNumber(trackingSale.id)}
          orderType="DIRECT_SALE"
          courierName={trackingSale.courier}
          trackingNumber={trackingSale.trackingNumber}
          currentStatus={trackingSale.status}
          recipientName={trackingSale.florist?.name}
          shippedAt={trackingSale.shippedAt}
          deliveredAt={trackingSale.deliveredAt}
          userRole="SUPPLIER"
          onStatusUpdated={() => {
            void fetchSales(true);
          }}
        />
      )}
    </div>
  );
}
