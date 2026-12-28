"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, Loader2 } from "lucide-react";
import Modal from "@/components/forms/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import TabNavigation from "@/components/ui/TabNavigation";
import DataStateWrapper from "@/components/ui/DataStateWrapper";
import SupplierDeliveryStatus from "@/components/ui/SupplierDeliveryStatus";
import ShipmentTrackingModal from "@/components/ui/ShipmentTrackingModal";
import SearchInput from "@/components/ui/SearchInput";
import Pagination from "@/components/ui/Pagination";
import PickupReadinessBanner from "@/components/supplier/PickupReadinessBanner";
import { formatRupiah } from "@/lib/utils/formatters";
import {
  getSupplierShipments,
  getSupplierReadyToShipOrders,
  getSupplierBiteshipRateQuote,
  getSupplierProfile,
  autoCreateSupplierShipment,
  confirmSupplierShipmentHandover,
  SupplierUnifiedShipment,
  SupplierReadyToShipOrder,
  SupplierBiteshipRate,
  SupplierLockedCourier,
  SupplierPickupReadiness,
} from "@/lib/api/supplier";

const SHIPMENTS_PER_PAGE = 10;
const READY_ORDERS_PER_PAGE = 9;

function SupplierShipmentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const orderIdParam = searchParams.get("orderId");

  const [shipments, setShipments] = useState<SupplierUnifiedShipment[]>([]);
  const [readyOrders, setReadyOrders] = useState<SupplierReadyToShipOrder[]>([]);
  const [pickupReadiness, setPickupReadiness] =
    useState<SupplierPickupReadiness | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"shipments" | "ready">(
    tabParam === "ready" ? "ready" : "shipments",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [readySearchQuery, setReadySearchQuery] = useState("");
  const [readyTypeFilter, setReadyTypeFilter] = useState<
    "ALL" | "DIRECT_SALE" | "PREORDER"
  >("ALL");
  const [copiedAwbId, setCopiedAwbId] = useState<string | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);
  const [shipmentsPage, setShipmentsPage] = useState(1);
  const [readyPage, setReadyPage] = useState(1);
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(
    null,
  );
  const handledOrderIdRef = useRef<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] =
    useState<SupplierReadyToShipOrder | null>(null);
  const [availableRates, setAvailableRates] = useState<SupplierBiteshipRate[]>([]);
  const [lockedCourier, setLockedCourier] = useState<SupplierLockedCourier | null>(null);
  const [selectedRate, setSelectedRate] = useState<string>("");
  const [isFetchingRates, setIsFetchingRates] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [lastCreatedShipment, setLastCreatedShipment] = useState<{
    id: string;
    orderNumber: string;
    trackingNumber: string | null;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const rateReqSeqRef = useRef(0);

  // Konfirmasi Serahkan ke Kurir langsung dari daftar pengiriman
  const [handoverTarget, setHandoverTarget] =
    useState<SupplierUnifiedShipment | null>(null);
  const [isHandingOver, setIsHandingOver] = useState(false);

  // Modal Tracking
  const [trackingShipment, setTrackingShipment] =
    useState<SupplierUnifiedShipment | null>(null);

  // Ambil tarif kurir untuk pesanan tertentu dengan guard anti-race condition
  const fetchRatesForOrder = useCallback(
    async (order: SupplierReadyToShipOrder) => {
      const reqId = ++rateReqSeqRef.current;
      setAvailableRates([]);
      setLockedCourier(null);
      setSelectedRate("");
      setModalError(null);
      setIsFetchingRates(true);

      try {
        const quote = await getSupplierBiteshipRateQuote(
          order.orderType,
          order.id,
        );
        if (rateReqSeqRef.current !== reqId) return;
        setAvailableRates(quote.rates);
        setLockedCourier(quote.lockedCourier);
        if (quote.rates.length > 0) {
          setSelectedRate(quote.rates[0].rate_id);
        } else if (quote.lockedCourier && quote.message) {
          setModalError(quote.message);
        }
      } catch (err) {
        if (rateReqSeqRef.current !== reqId) return;
        setModalError(
          err instanceof Error ? err.message : "Gagal mengambil tarif kurir",
        );
      } finally {
        if (rateReqSeqRef.current === reqId) {
          setIsFetchingRates(false);
        }
      }
    },
    [],
  );

  // Tutup modal buat resi & batalkan respons tarif yang masih tertunda
  const closeCreateModal = useCallback(() => {
    if (isSubmitting) return;
    rateReqSeqRef.current += 1;
    setIsFetchingRates(false);
    setIsModalOpen(false);
  }, [isSubmitting]);

  // Buka modal buat resi — langsung ambil tarif kurir
  const openCreateModal = useCallback(
    async (order: SupplierReadyToShipOrder) => {
      setSelectedOrder(order);
      setIsModalOpen(true);
      await fetchRatesForOrder(order);
    },
    [fetchRatesForOrder],
  );

  // Ambil data pengiriman dan pesanan siap kirim
  const fetchData = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      try {
        const [shipmentList, readyList, profileData] = await Promise.all([
          getSupplierShipments(),
          getSupplierReadyToShipOrders(),
          getSupplierProfile().catch(() => null),
        ]);
        setShipments(shipmentList);
        setReadyOrders(readyList);
        if (profileData?.pickupReadiness) {
          setPickupReadiness(profileData.pickupReadiness);
        }

        if (orderIdParam && handledOrderIdRef.current !== orderIdParam) {
          const targetIndex = readyList.findIndex((o) => o.id === orderIdParam);
          if (targetIndex !== -1) {
            const targetOrder = readyList[targetIndex];
            handledOrderIdRef.current = orderIdParam;
            setActiveTab("ready");
            setReadySearchQuery("");
            setReadyTypeFilter("ALL");
            setReadyPage(Math.floor(targetIndex / READY_ORDERS_PER_PAGE) + 1);
            setHighlightedOrderId(targetOrder.id);
            void openCreateModal(targetOrder);
            router.replace("/supplier/shipments?tab=ready", { scroll: false });
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Gagal memuat data pengiriman",
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [orderIdParam, openCreateModal, router],
  );

  useEffect(() => {
    void Promise.resolve().then(() => fetchData());
  }, [fetchData]);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyAwb = async (shipmentId: string, trackingNumber: string) => {
    try {
      await navigator.clipboard.writeText(trackingNumber);
      setCopiedAwbId(shipmentId);
      if (copyTimeoutRef.current) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedAwbId((current) => (current === shipmentId ? null : current));
      }, 2000);
    } catch {
      setActionError("Gagal menyalin nomor resi ke clipboard.");
    }
  };

  // Konfirmasi serahkan paket ke kurir (PAID -> SHIPPED) langsung dari baris pengiriman
  const handleConfirmHandover = async () => {
    if (!handoverTarget) return;
    const target = handoverTarget;
    try {
      setIsHandingOver(true);
      setActionError(null);
      setActionSuccess(null);
      setLastCreatedShipment(null);
      await confirmSupplierShipmentHandover(target.id);
      setHandoverTarget(null);
      setActionSuccess(
        `Paket ${target.orderNumber} berhasil dikonfirmasi diserahkan ke kurir ${target.courier}. Status kini Dikirim.`,
      );
      await fetchData(true);
    } catch (err) {
      setHandoverTarget(null);
      setActionError(
        err instanceof Error
          ? err.message
          : "Gagal mengonfirmasi penyerahan paket ke kurir",
      );
    } finally {
      setIsHandingOver(false);
    }
  };

  // Submit pembuatan pengiriman & penerbitan resi
  const handleShipmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    try {
      setIsSubmitting(true);
      setModalError(null);

      const rateObj = availableRates.find((r) => r.rate_id === selectedRate);
      if (!rateObj) {
        throw new Error("Pilih opsi layanan kurir terlebih dahulu");
      }

      const result = await autoCreateSupplierShipment({
        orderType: selectedOrder.orderType,
        orderId: selectedOrder.id,
        courierCompany: rateObj.courier.code,
        courierType: rateObj.courier.service_code,
      });

      const createdOrderId = selectedOrder.id;
      const orderNumber = selectedOrder.orderNumber;
      rateReqSeqRef.current += 1;
      setIsModalOpen(false);
      setSelectedOrder(null);
      setLastCreatedShipment({
        id: createdOrderId,
        orderNumber,
        trackingNumber: result.trackingNumber || null,
      });
      setActionSuccess(
        `Resi pengiriman untuk ${orderNumber} berhasil dibuat (${result.courier} · ${result.trackingNumber || "Menunggu nomor resi"}).`,
      );
      await fetchData(true);
      setActiveTab("shipments");
      setShipmentsPage(1);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Gagal memproses pengiriman",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Buka modal pelacakan
  const handleOpenTracking = (shipment: SupplierUnifiedShipment) => {
    setTrackingShipment(shipment);
  };

  // Hitung metrik statistik
  const bookedShipments = useMemo(
    () => shipments.filter((s) => s.biteshipOrderId),
    [shipments],
  );
  const shippedCount = bookedShipments.filter(
    (s) => s.status === "SHIPPED",
  ).length;
  const totalShipments = bookedShipments.length;
  const bookedCount = bookedShipments.filter((s) => s.status === "PAID").length;
  const deliveredCount = bookedShipments.filter(
    (s) => s.status === "DELIVERED",
  ).length;
  const readyCount = readyOrders.length;

  // Filter data tabel
  const filteredShipments = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    const aliasOrderKeyword = keyword.startsWith("sl-")
      ? `so-${keyword.slice(3)}`
      : keyword.startsWith("#")
        ? keyword.slice(1)
        : keyword;
    return bookedShipments.filter((s) => {
      if (statusFilter !== "ALL" && s.status !== statusFilter) return false;
      if (!keyword) return true;
      const orderNumLower = s.orderNumber.toLowerCase();
      return (
        orderNumLower.includes(keyword) ||
        (aliasOrderKeyword.length > 0 &&
          (orderNumLower.includes(aliasOrderKeyword) ||
            s.orderId.toLowerCase().includes(aliasOrderKeyword))) ||
        s.recipient.name.toLowerCase().includes(keyword) ||
        s.itemName.toLowerCase().includes(keyword) ||
        (s.trackingNumber?.toLowerCase().includes(keyword) ?? false)
      );
    });
  }, [bookedShipments, searchQuery, statusFilter]);

  const shipmentsTotalPages = Math.max(
    1,
    Math.ceil(filteredShipments.length / SHIPMENTS_PER_PAGE),
  );
  const safeShipmentsPage = Math.min(shipmentsPage, shipmentsTotalPages);
  const paginatedShipments = useMemo(() => {
    const start = (safeShipmentsPage - 1) * SHIPMENTS_PER_PAGE;
    return filteredShipments.slice(start, start + SHIPMENTS_PER_PAGE);
  }, [filteredShipments, safeShipmentsPage]);

  const filteredReadyOrders = useMemo(() => {
    const keyword = readySearchQuery.trim().toLowerCase();
    const aliasOrderKeyword = keyword.startsWith("sl-")
      ? `so-${keyword.slice(3)}`
      : keyword.startsWith("#")
        ? keyword.slice(1)
        : keyword;
    return readyOrders.filter((o) => {
      if (readyTypeFilter !== "ALL" && o.orderType !== readyTypeFilter) {
        return false;
      }
      if (!keyword) return true;
      const orderNumLower = o.orderNumber.toLowerCase();
      return (
        orderNumLower.includes(keyword) ||
        (aliasOrderKeyword.length > 0 &&
          (orderNumLower.includes(aliasOrderKeyword) ||
            o.id.toLowerCase().includes(aliasOrderKeyword))) ||
        o.buyer.name.toLowerCase().includes(keyword) ||
        o.itemName.toLowerCase().includes(keyword) ||
        (o.buyer.address?.toLowerCase().includes(keyword) ?? false)
      );
    });
  }, [readyOrders, readySearchQuery, readyTypeFilter]);

  const readyTotalPages = Math.max(
    1,
    Math.ceil(filteredReadyOrders.length / READY_ORDERS_PER_PAGE),
  );
  const safeReadyPage = Math.min(readyPage, readyTotalPages);
  const paginatedReadyOrders = useMemo(() => {
    const start = (safeReadyPage - 1) * READY_ORDERS_PER_PAGE;
    return filteredReadyOrders.slice(start, start + READY_ORDERS_PER_PAGE);
  }, [filteredReadyOrders, safeReadyPage]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Header Halaman */}
      <div className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Pengiriman
          </h1>
          <p className="mt-1.5 text-sm text-white/65 tabular-nums">
            {readyCount} perlu resi · {shippedCount} dalam perjalanan
          </p>
        </div>
        <button
          type="button"
          disabled={isRefreshing}
          onClick={() => void fetchData(true)}
          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-5 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 sm:w-auto"
        >
          {isRefreshing && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>Segarkan</span>
        </button>
      </div>

      {pickupReadiness && !pickupReadiness.isReady && (
        <PickupReadinessBanner
          readiness={pickupReadiness}
          returnTo="/supplier/shipments"
        />
      )}

      {/* Panel Statistik Pengiriman */}
      <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-4">
        <div className="min-w-0 border-b border-r border-border p-4 sm:p-5 lg:border-b-0">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Total Pengiriman
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
            {totalShipments}{" "}
            <span className="inline-block text-xs font-normal tabular-nums text-muted-foreground">
              ({deliveredCount} selesai)
            </span>
          </p>
        </div>
        <div className="min-w-0 border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Perlu Resi
          </p>
          <p
            className={`mt-2 break-words text-2xl font-bold tabular-nums sm:text-3xl ${
              readyCount > 0 ? "text-warning" : "text-foreground"
            }`}
          >
            {readyCount}
          </p>
        </div>
        <div className="min-w-0 border-r border-border p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Menunggu Kurir
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-primary sm:text-3xl">
            {bookedCount}
          </p>
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Dalam Perjalanan
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-primary sm:text-3xl">
            {shippedCount}
          </p>
        </div>
      </div>

      {actionSuccess && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="min-w-0 break-words">{actionSuccess}</span>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {lastCreatedShipment && (
              <a
                href={`/api/supplier/shipments/${lastCreatedShipment.id}/label`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center justify-center rounded-sm border border-success/30 bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container"
              >
                Cetak Label
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setActionSuccess(null);
                setLastCreatedShipment(null);
              }}
              className="shrink-0 text-xs font-semibold underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-error/30 bg-error/5 px-4 py-3 text-sm text-error"
        >
          <span className="min-w-0 break-words">{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="shrink-0 text-xs font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Navigasi Tab */}
      <TabNavigation
        tabs={[
          {
            id: "shipments",
            label: "Daftar Pengiriman",
            badge: totalShipments,
          },
          {
            id: "ready",
            label: "Perlu Resi",
            badge: readyCount,
          },
        ]}
        activeTab={activeTab}
        onChange={(tab) => setActiveTab(tab as "shipments" | "ready")}
      />

      {/* TAB 1: DAFTAR PENGIRIMAN */}
      {activeTab === "shipments" && (
        <div className="space-y-4">
          {/* Bar Filter & Pencarian */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput
              value={searchQuery}
              onChange={(value) => {
                setSearchQuery(value);
                setShipmentsPage(1);
              }}
              placeholder="Cari order, florist, atau no. resi..."
              className="w-full lg:max-w-md"
            />
            <div className="flex flex-wrap gap-2">
              {["ALL", "PAID", "SHIPPED", "DELIVERED"].map((st) => {
                const isActive = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setStatusFilter(st);
                      setShipmentsPage(1);
                    }}
                    className={`min-h-10 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-surface text-muted-foreground hover:bg-surface-container-low hover:text-foreground"
                    }`}
                  >
                    {st === "ALL"
                      ? "Semua"
                      : st === "PAID"
                        ? "Menunggu Kurir"
                        : st === "SHIPPED"
                          ? "Dalam Perjalanan"
                          : "Selesai"}
                  </button>
                );
              })}
            </div>
          </div>

          <DataStateWrapper
            isLoading={isLoading && bookedShipments.length === 0}
            error={error}
            isEmpty={filteredShipments.length === 0}
            emptyTitle={
              searchQuery || statusFilter !== "ALL"
                ? "Tidak ada pengiriman yang cocok"
                : "Belum ada pengiriman"
            }
            emptyDescription={
              searchQuery || statusFilter !== "ALL"
                ? "Ubah kata kunci atau filter status."
                : "Pengiriman tampil setelah resi diterbitkan."
            }
            onRetry={() => void fetchData()}
          >
            <div className="space-y-4">
              {/* Daftar Kartu Pengiriman Mobile (< md) */}
              <div className="space-y-3 md:hidden">
                {paginatedShipments.map((s) => (
                  <article
                    key={s.id}
                    className="space-y-3 rounded-2xl border border-border bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-all font-mono text-xs font-bold text-foreground">
                          {s.orderNumber}
                        </p>
                        <span className="mt-1 inline-block rounded bg-surface-container px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                          {s.orderType === "PREORDER"
                            ? "Pre-Order Panen"
                            : "Penjualan Stok"}
                        </span>
                      </div>
                      <div className="min-w-0 [&_p]:break-all">
                        <SupplierDeliveryStatus
                          status={s.status}
                          booked={true}
                          bookedAt={s.shippedAt}
                          deliveredAt={s.deliveredAt}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 border-t border-border pt-3 text-xs">
                      <p className="break-words font-semibold text-foreground">
                        {s.recipient.name}
                      </p>
                      <p className="break-words text-muted-foreground">
                        {s.recipient.address}
                      </p>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-1">
                        <span className="min-w-0 break-words font-medium text-foreground">
                          {s.itemName}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {(s.weight / 1000).toFixed(1)} kg ·{" "}
                          <strong className="text-foreground">
                            {formatRupiah(s.totalAmount)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-surface-container-lowest p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-foreground">
                          {s.courier}
                        </span>
                        {s.service && (
                          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary">
                            {s.service}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p className="min-w-0 break-all font-mono text-xs text-muted-foreground">
                          {s.trackingNumber || "Menunggu resi"}
                        </p>
                        {s.trackingNumber && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyAwb(s.id, s.trackingNumber!)
                            }
                            aria-label={`Salin nomor resi ${s.trackingNumber}`}
                            className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-sm border px-2 py-1 text-[11px] font-semibold transition-colors ${
                              copiedAwbId === s.id
                                ? "border-success/30 bg-success/10 text-success"
                                : "border-border bg-surface text-foreground hover:bg-surface-container"
                            }`}
                          >
                            {copiedAwbId === s.id ? (
                              <>
                                <Check
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                <span>Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>Salin</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {s.biteshipOrderId && (
                      <div className="space-y-2 border-t border-border pt-3">
                        {s.status === "PAID" && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setHandoverTarget(s);
                            }}
                            className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                          >
                            Serahkan ke Kurir
                          </button>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenTracking(s)}
                            className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container"
                            title="Lacak Perjalanan Paket"
                          >
                            Lacak
                          </button>
                          <a
                            href={`/api/supplier/shipments/${s.id}/label`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container"
                            title="Cetak Label Pengiriman AWB"
                          >
                            Label
                          </a>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>

              {/* Tabel Daftar Pengiriman Desktop (>= md) */}
              <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
                <div
                  role="region"
                  aria-label="Tabel daftar pengiriman"
                  className="overflow-x-auto overscroll-x-contain"
                >
                  <table className="w-full min-w-[850px] text-left text-sm">
                    <thead className="border-b border-border bg-surface-container-lowest text-xs font-medium uppercase text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-4 py-3.5 lg:px-5 lg:py-4">
                          No. Order &amp; Tipe
                        </th>
                        <th scope="col" className="px-4 py-3.5 lg:px-5 lg:py-4">
                          Florist Penerima
                        </th>
                        <th scope="col" className="px-4 py-3.5 lg:px-5 lg:py-4">
                          Bunga &amp; Bobot
                        </th>
                        <th scope="col" className="px-4 py-3.5 lg:px-5 lg:py-4">
                          Kurir &amp; Resi
                        </th>
                        <th scope="col" className="px-4 py-3.5 lg:px-5 lg:py-4">
                          Status
                        </th>
                        <th scope="col" className="px-4 py-3.5 text-right lg:px-5 lg:py-4">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {paginatedShipments.map((s) => (
                        <tr
                          key={s.id}
                          className="hover:bg-surface-container-lowest/50"
                        >
                          <td className="px-4 py-3.5 lg:px-5 lg:py-4">
                            <p className="font-mono text-xs font-bold text-foreground">
                              {s.orderNumber}
                            </p>
                            <span className="mt-1 inline-block rounded bg-surface-container px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                              {s.orderType === "PREORDER"
                                ? "Pre-Order Panen"
                                : "Penjualan Stok"}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 lg:px-5 lg:py-4">
                            <p className="text-xs font-semibold text-foreground">
                              {s.recipient.name}
                            </p>
                            <p className="max-w-[200px] truncate text-[11px] text-muted-foreground">
                              {s.recipient.address}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 lg:px-5 lg:py-4">
                            <p className="text-xs font-medium text-foreground">
                              {s.itemName}
                            </p>
                            <p className="text-[11px] tabular-nums text-muted-foreground">
                              {(s.weight / 1000).toFixed(1)} kg •{" "}
                              {formatRupiah(s.totalAmount)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 lg:px-5 lg:py-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-foreground">
                                {s.courier}
                              </span>
                              {s.service && (
                                <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary">
                                  {s.service}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-1.5">
                              <p className="font-mono text-xs text-muted-foreground">
                                {s.trackingNumber || "Menunggu resi"}
                              </p>
                              {s.trackingNumber && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyAwb(s.id, s.trackingNumber!)
                                  }
                                  aria-label={`Salin nomor resi ${s.trackingNumber}`}
                                  title={
                                    copiedAwbId === s.id
                                      ? "Nomor resi disalin"
                                      : "Salin nomor resi"
                                  }
                                  className={`inline-flex shrink-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                    copiedAwbId === s.id
                                      ? "border-success/30 bg-success/10 text-success"
                                      : "border-border bg-surface text-muted-foreground hover:bg-surface-container hover:text-foreground"
                                  }`}
                                >
                                  {copiedAwbId === s.id ? (
                                    <>
                                      <Check
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>Disalin</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>Salin</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 lg:px-5 lg:py-4">
                            <SupplierDeliveryStatus
                              status={s.status}
                              booked={true}
                              bookedAt={s.shippedAt}
                              deliveredAt={s.deliveredAt}
                            />
                          </td>
                          <td className="px-4 py-3.5 text-right lg:px-5 lg:py-4">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Tombol Serahkan ke Kurir (PAID -> SHIPPED) */}
                              {s.status === "PAID" && s.biteshipOrderId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionError(null);
                                    setHandoverTarget(s);
                                  }}
                                  className="inline-flex min-h-9 items-center whitespace-nowrap rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                                >
                                  Serahkan ke Kurir
                                </button>
                              )}

                              {/* Tombol Lacak */}
                              {s.biteshipOrderId && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenTracking(s)}
                                  className="inline-flex min-h-9 items-center rounded-sm border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-container"
                                  title="Lacak Perjalanan Paket"
                                >
                                  Lacak
                                </button>
                              )}

                              {/* Tautan Native Cetak Label AWB */}
                              {s.biteshipOrderId && (
                                <a
                                  href={`/api/supplier/shipments/${s.id}/label`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-9 items-center rounded-sm border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-container"
                                  title="Cetak Label Pengiriman AWB"
                                >
                                  Label
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <Pagination
                currentPage={safeShipmentsPage}
                totalPages={shipmentsTotalPages}
                onPageChange={setShipmentsPage}
                ariaLabel="Navigasi halaman daftar pengiriman"
              />
            </div>
          </DataStateWrapper>
        </div>
      )}

      {/* TAB 2: SIAP DIKIRIM (PERLU RESI) */}
      {activeTab === "ready" && (
        <div className="space-y-4">
          {/* Bar Pencarian & Filter Tipe Pesanan */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput
              value={readySearchQuery}
              onChange={(value) => {
                setReadySearchQuery(value);
                setReadyPage(1);
              }}
              placeholder="Cari order, florist, atau bunga..."
              className="w-full lg:max-w-md"
            />
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "ALL", label: "Semua" },
                  { id: "DIRECT_SALE", label: "Stok Langsung" },
                  { id: "PREORDER", label: "Pre-Order" },
                ] as const
              ).map((opt) => {
                const isActive = readyTypeFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setReadyTypeFilter(opt.id);
                      setReadyPage(1);
                    }}
                    className={`min-h-10 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-surface text-muted-foreground hover:bg-surface-container-low hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <DataStateWrapper
            isLoading={isLoading && readyOrders.length === 0}
            error={error}
            isEmpty={filteredReadyOrders.length === 0}
            emptyTitle={
              readySearchQuery || readyTypeFilter !== "ALL"
                ? "Tidak ada pesanan yang cocok"
                : "Tidak ada pesanan perlu resi"
            }
            emptyDescription={
              readySearchQuery || readyTypeFilter !== "ALL"
                ? "Ubah kata kunci atau filter tipe pesanan."
                : "Pesanan lunas yang siap dibuatkan resi akan tampil di sini."
            }
            onRetry={() => void fetchData()}
          >
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {paginatedReadyOrders.map((order) => {
                  const isHighlighted = highlightedOrderId === order.id;
                  const billedWeightGrams = Math.max(
                    1000,
                    order.weight || order.quantity * 100,
                  );
                  return (
                  <article
                    key={order.id}
                    className={`flex min-w-0 flex-col justify-between space-y-4 rounded-2xl border p-4 transition-colors sm:p-5 ${
                      isHighlighted
                        ? "border-primary bg-primary/5"
                        : "border-border bg-surface hover:border-primary/40"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="break-all font-mono text-xs font-bold text-foreground">
                              {order.orderNumber}
                            </p>
                            <span
                              className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                order.orderType === "PREORDER"
                                  ? "border border-primary/25 bg-primary/10 text-primary"
                                  : "border border-border bg-surface-container text-muted-foreground"
                              }`}
                            >
                              {order.orderType === "PREORDER"
                                ? "Pre-Order"
                                : "Stok Langsung"}
                            </span>
                          </div>
                          <p className="mt-0.5 break-words text-xs font-semibold text-foreground">
                            {order.buyer.name}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center rounded-md border border-success/20 bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
                          LUNAS
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs">
                        <p className="break-words font-semibold text-foreground">
                          {order.itemName}
                        </p>
                        <p className="line-clamp-2 break-words text-muted-foreground">
                          {order.buyer.address || "Alamat belum dilengkapi"}
                        </p>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-1">
                          <span className="shrink-0 text-muted-foreground">
                            Jumlah &amp; Berat
                          </span>
                          <span className="text-right font-medium tabular-nums text-foreground">
                            {order.quantity.toLocaleString("id-ID")}{" "}
                            {order.unit || "tangkai"} (~
                            {(billedWeightGrams / 1000).toFixed(1)} kg)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <span className="shrink-0 text-muted-foreground">Total</span>
                          <span className="text-right font-bold tabular-nums text-foreground">
                            {formatRupiah(order.totalAmount)}
                          </span>
                        </div>
                        {order.selectedCourier && order.selectedService && (
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                            <span className="shrink-0 text-muted-foreground">Kurir</span>
                            <span className="min-w-0 break-words text-right font-semibold uppercase text-foreground">
                              {order.selectedCourier} · {order.selectedService}
                            </span>
                          </div>
                        )}
                        {order.quotedShippingCost != null &&
                          order.quotedShippingCost > 0 && (
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                              <span className="shrink-0 text-muted-foreground">
                                Ongkir Dibayar
                              </span>
                              <span className="text-right font-semibold tabular-nums text-foreground">
                                {formatRupiah(order.quotedShippingCost)}
                              </span>
                            </div>
                          )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openCreateModal(order)}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary py-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      Buat Resi
                    </button>
                  </article>
                  );
                })}
              </div>

              <Pagination
                currentPage={safeReadyPage}
                totalPages={readyTotalPages}
                onPageChange={setReadyPage}
                ariaLabel="Navigasi halaman pesanan perlu dibuat resi"
              />
            </div>
          </DataStateWrapper>
        </div>
      )}

      {/* MODAL BUAT RESI PENGIRIMAN */}
      <Modal
        isOpen={isModalOpen && Boolean(selectedOrder)}
        onClose={closeCreateModal}
        headerVariant="dark"
        title="Buat Resi Pengiriman"
        subtitle={
          selectedOrder
            ? `${selectedOrder.orderNumber} · ${selectedOrder.buyer.name}`
            : undefined
        }
        size="sm"
      >
        {selectedOrder && (
          <div className="space-y-4">
            {modalError && (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-error/30 bg-error/5 p-3 text-xs text-error"
              >
                <p>{modalError}</p>
                {/(alamat|kode pos|telepon)/i.test(modalError) && (
                  <Link
                    href="/supplier/settings?returnTo=/supplier/shipments"
                    className="inline-flex font-semibold text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    Perbaiki di Pengaturan Kebun
                  </Link>
                )}
              </div>
            )}

            <form onSubmit={handleShipmentSubmit} className="space-y-4">
              {/* Ringkasan Tujuan */}
              <div className="space-y-2 rounded-xl bg-surface-container-low p-3.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">Florist Penerima:</span>
                  <span className="min-w-0 break-words text-right font-semibold text-foreground">
                    {selectedOrder.buyer.name}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">Alamat Tujuan:</span>
                  <span className="min-w-0 break-words text-right text-foreground">
                    {selectedOrder.buyer.address || "-"}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">Barang:</span>
                  <span className="min-w-0 break-words text-right font-semibold text-foreground">
                    {selectedOrder.itemName}
                  </span>
                </div>
              </div>

              {lockedCourier && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-xs">
                  <p className="font-semibold text-foreground">
                    Kurir Pilihan Florist (Terkunci)
                  </p>
                  <p className="mt-1 break-words text-muted-foreground">
                    <span className="font-semibold uppercase text-foreground">
                      {lockedCourier.courier} · {lockedCourier.service}
                    </span>{" "}
                    — ongkir{" "}
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatRupiah(lockedCourier.shippingCost)}
                    </span>{" "}
                    sudah dibayar florist saat checkout.
                  </p>
                </div>
              )}

              {/* Pilih Layanan Kurir */}
              <div className="space-y-3">
                <p className="block text-xs font-semibold text-foreground">
                  {lockedCourier
                    ? "Konfirmasi Layanan Kurir"
                    : "Pilih Layanan Kurir"}
                </p>

                {isFetchingRates ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-xs text-muted-foreground">
                    <Loader2
                      className="h-5 w-5 animate-spin text-primary"
                      aria-hidden="true"
                    />
                    <span>Memuat tarif kurir...</span>
                  </div>
                ) : availableRates.length === 0 ? (
                  <div className="space-y-3 rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    <p>Layanan kurir belum tersedia untuk rute ini.</p>
                  </div>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {availableRates.map((r) => {
                      const priceDiff = lockedCourier
                        ? Math.round(r.price) - lockedCourier.shippingCost
                        : 0;
                      return (
                        <label
                          key={r.rate_id}
                          className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${
                            selectedRate === r.rate_id
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-surface-container-low"
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <input
                              type="radio"
                              name="courier_rate"
                              value={r.rate_id}
                              checked={selectedRate === r.rate_id}
                              onChange={() => setSelectedRate(r.rate_id)}
                              className="mt-0.5 shrink-0 text-primary focus:ring-primary"
                            />
                            <div className="min-w-0">
                              <p className="break-words text-xs font-bold text-foreground">
                                {r.courier.name} ({r.courier.service_name})
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Estimasi tiba: {r.estimated_days}
                              </p>
                              {lockedCourier && priceDiff !== 0 && (
                                <p className="mt-0.5 break-words text-[11px] font-medium text-warning">
                                  Tarif live berbeda {priceDiff > 0 ? "+" : ""}
                                  {formatRupiah(priceDiff)} dari ongkir checkout
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="pl-6 sm:shrink-0 sm:pl-0 sm:text-right">
                            <span className="text-xs font-bold tabular-nums text-primary">
                              {formatRupiah(r.price)}
                            </span>
                            {lockedCourier && (
                              <p className="text-[11px] text-muted-foreground">
                                Tarif live kurir
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}

                {!isFetchingRates && (modalError || availableRates.length === 0) && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void fetchRatesForOrder(selectedOrder)}
                      className="inline-flex min-h-9 w-full items-center justify-center rounded-sm border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container disabled:opacity-50 sm:w-auto"
                    >
                      Muat Ulang Tarif
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-4 sm:flex-row sm:justify-end sm:gap-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeCreateModal}
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedRate}
                  className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
                >
                  {isSubmitting && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>Terbitkan Resi</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* DIALOG KONFIRMASI SERAHKAN KE KURIR */}
      <ConfirmDialog
        isOpen={Boolean(handoverTarget)}
        onClose={() => !isHandingOver && setHandoverTarget(null)}
        onConfirm={handleConfirmHandover}
        title="Serahkan paket ke kurir?"
        description={
          handoverTarget
            ? `Konfirmasi bahwa paket ${handoverTarget.orderNumber} untuk ${handoverTarget.recipient.name} telah diserahkan ke kurir ${handoverTarget.courier}. Status akan berubah menjadi Dikirim agar florist dapat memantau dan mengonfirmasi penerimaan.`
            : ""
        }
        confirmLabel="Ya, Serahkan ke Kurir"
        cancelLabel="Batal"
        loading={isHandingOver}
      />

      {/* MODAL PELACAKAN PENGIRIMAN */}
      {trackingShipment && (
        <ShipmentTrackingModal
          isOpen={Boolean(trackingShipment)}
          onClose={() => setTrackingShipment(null)}
          shipmentId={trackingShipment.id}
          orderNumber={trackingShipment.orderNumber}
          orderType={trackingShipment.orderType}
          courierName={trackingShipment.courier}
          trackingNumber={trackingShipment.trackingNumber}
          currentStatus={trackingShipment.status}
          recipientName={trackingShipment.recipient?.name}
          recipientAddress={trackingShipment.recipient?.address}
          shippedAt={trackingShipment.shippedAt}
          deliveredAt={trackingShipment.deliveredAt}
          userRole="SUPPLIER"
          onStatusUpdated={() => void fetchData(true)}
        />
      )}
    </div>
  );
}

export default function SupplierShipmentsPage() {
  return (
    <Suspense fallback={<LoadingSpinner message="Memuat data pengiriman..." />}>
      <SupplierShipmentsContent />
    </Suspense>
  );
}
