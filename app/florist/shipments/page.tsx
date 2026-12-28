"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import Modal from "@/components/forms/Modal";
import { LoadingSpinner, Pagination } from "@/components/ui";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import TabNavigation from "@/components/ui/TabNavigation";
import DataStateWrapper from "@/components/ui/DataStateWrapper";
import { ShipmentTable } from "@/components/florist/ShipmentTable";
import { OutgoingShipmentTable } from "@/components/florist/OutgoingShipmentTable";
import ShipmentStats from "@/components/florist/ShipmentStats";
import ShipmentFilters from "@/components/florist/ShipmentFilters";
import { fetchPaginatedCollection } from "@/lib/fetchPaginatedCollection";
import { formatRupiah } from "@/lib/utils/formatters";
import { ApiClientError } from "@/lib/api/client";
import {
  trackFloristShipment,
  getFloristShipmentRateQuote,
  autoCreateFloristShipment,
  updateFloristShipment,
  type FloristLockedCourier,
  type FloristShipmentRate,
} from "@/lib/api/florist";

interface Shipment {
  id: string;
  orderId: string;
  courier: string;
  service: string | null;
  trackingNumber: string | null;
  status: string;
  estimatedDays: number | null;
  shippingCost: number;
  weight: number | null;
  biteshipOrderId?: string | null;
  biteshipLabelUrl?: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  destinationAddress?: {
    street: string;
    city: string;
    province: string;
    postalCode: string;
  };
  order: {
    id: string;
    orderNumber: string;
    totalAmount: number;
    status: string;
    user: {
      name: string;
      email: string;
    };
  };
}

interface Order {
  id: string;
  orderNumber: string;
  totalAmount: number;
  shippingCost: number;
  shippingCourier?: string | null;
  shippingService?: string | null;
  status: string;
  shipment?: {
    id: string;
    status: string;
  } | null;
  user: {
    name: string;
    email: string;
  };
}

const SHIPMENTS_PER_PAGE = 10;
const PAID_ORDERS_PER_PAGE = 9;

function FloristShipmentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") || "";
  const initialOrderId = searchParams.get("orderId");
  const consumedOrderIdRef = useRef<string | null>(null);

  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [paidOrders, setPaidOrders] = useState<Order[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [shipmentsPage, setShipmentsPage] = useState(1);
  const [paidOrdersPage, setPaidOrdersPage] = useState(1);
  const [activeTab, setActiveTab] = useState<"shipments" | "create">("shipments");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string>("");
  const [pendingStatusConfirm, setPendingStatusConfirm] = useState<{
    shipment: Shipment;
    nextStatus: "CANCELLED" | "DELIVERED";
  } | null>(null);

  const [formData, setFormData] = useState({
    courier: "",
    service: "",
    trackingNumber: "",
    estimatedDays: "",
    weight: "",
    status: "PENDING",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // State untuk pilihan tarif kurir otomatis Biteship
  const [availableRates, setAvailableRates] = useState<FloristShipmentRate[]>([]);
  const [lockedCourier, setLockedCourier] = useState<FloristLockedCourier | null>(null);
  const [selectedRate, setSelectedRate] = useState<string>("");
  const [isFetchingRates, setIsFetchingRates] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Perbarui data pengiriman dan sinkronkan status kurir aktif dari server
  const handleRefreshData = async () => {
    setIsRefreshing(true);
    try {
      const activeBiteshipShipments = shipments.filter(
        (item) =>
          Boolean(item.biteshipOrderId) &&
          item.status !== "DELIVERED" &&
          item.status !== "CANCELLED",
      );
      if (activeBiteshipShipments.length > 0) {
        await Promise.allSettled(
          activeBiteshipShipments.map((item) => trackFloristShipment(item.id)),
        );
      }
      await fetchData();
    } catch {
      // Abaikan error sinkron sementara
    } finally {
      setIsRefreshing(false);
    }
  };

  async function fetchData() {
    await Promise.all([fetchShipments(), fetchPaidOrders()]);
  }

  const fetchShipments = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await fetchPaginatedCollection<Shipment>("/api/florist/shipments", "shipments");
      setShipments(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPaidOrders = async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const data = await fetchPaginatedCollection<Order>("/api/florist/orders?status=PAID", "orders");
      setPaidOrders(data.filter((order) => order.status === "PAID" && !order.shipment));
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : "Gagal memuat order");
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchData();
    }, 0);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!initialOrderId || consumedOrderIdRef.current === initialOrderId) {
      return;
    }
    consumedOrderIdRef.current = initialOrderId;
    const timer = window.setTimeout(() => {
      setActiveTab("create");
      void openCreateModal(initialOrderId);
    }, 0);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrderId]);

  const openCreateModal = async (orderId?: string) => {
    setModalMode("create");
    setSelectedShipment(null);
    setSelectedOrderId(orderId || "");
    setFormData({
      courier: "",
      service: "",
      trackingNumber: "",
      estimatedDays: "",
      weight: "",
      status: "PENDING",
    });
    setFormErrors({});
    setAvailableRates([]);
    setLockedCourier(null);
    setSelectedRate("");
    setIsModalOpen(true);

    // Auto-fetch rates kurir Biteship
    if (orderId) {
      await fetchRates(orderId);
    }
  };

  const fetchRates = async (orderId: string) => {
    setIsFetchingRates(true);
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next.rates;
      delete next.submit;
      return next;
    });
    setAvailableRates([]);
    setSelectedRate("");
    try {
      const quote = await getFloristShipmentRateQuote(orderId);
      setAvailableRates(quote.rates);
      setLockedCourier(quote.lockedCourier);
      if (quote.rates.length > 0) {
        setSelectedRate(quote.rates[0].rate_id);
      } else if (quote.lockedCourier && quote.message) {
        setFormErrors((prev) => ({ ...prev, rates: quote.message! }));
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gagal mengambil tarif kurir";

      setFormErrors((prev) => ({ ...prev, rates: message }));
    } finally {
      setIsFetchingRates(false);
    }
  };

  const openEditModal = (shipment: Shipment) => {
    setModalMode("edit");
    setSelectedShipment(shipment);
    setFormData({
      courier: shipment.courier,
      service: shipment.service || "",
      trackingNumber: shipment.trackingNumber || "",
      estimatedDays: shipment.estimatedDays?.toString() || "",
      weight: shipment.weight != null ? (shipment.weight / 1000).toString() : "",
      status: shipment.status,
    });
    setFormErrors({});
    setIsModalOpen(true);
  };

  const clearOrderIdQuery = () => {
    if (!searchParams.has("orderId")) return;
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("orderId");
    const qs = nextParams.toString();
    router.replace(qs ? `/florist/shipments?${qs}` : "/florist/shipments", {
      scroll: false,
    });
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedShipment(null);
    setSelectedOrderId("");
    clearOrderIdQuery();
  };

  const executeShipmentStatusUpdate = async (
    shipmentId: string,
    nextStatus: string,
  ) => {
    setIsSubmitting(true);
    try {
      await updateFloristShipment(shipmentId, {
        status: nextStatus,
      });

      await fetchData();
      setPendingStatusConfirm(null);
      closeModal();
      setActiveTab("shipments");
    } catch (err) {
      setPendingStatusConfirm(null);
      if (err instanceof ApiClientError && Array.isArray(err.errors)) {
        const fieldErrors: Record<string, string> = {};
        err.errors.forEach(
          (fieldErr: { path?: (string | number)[]; message: string }) => {
            const field = fieldErr.path?.[0] || "submit";
            fieldErrors[String(field)] = fieldErr.message;
          },
        );
        setFormErrors(fieldErrors);
        return;
      }
      const message = err instanceof Error ? err.message : "Unknown error";
      setFormErrors({ submit: message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (modalMode === "create") {
      // Penerbitan resi otomatis via Biteship
      if (!selectedOrderId) {
        setFormErrors({ submit: "Pilih pesanan yang sudah lunas terlebih dahulu" });
        return;
      }
      if (!selectedRate) {
        setFormErrors({ rates: "Pilih kurir terlebih dahulu" });
        return;
      }

      setIsSubmitting(true);
      try {
        const selectedRateData = availableRates.find(
          (r) => r.rate_id === selectedRate,
        );
        if (!selectedRateData) throw new Error("Tarif kurir tidak ditemukan");

        await autoCreateFloristShipment({
          orderId: selectedOrderId,
          courierCompany: selectedRateData.courier.code,
          courierType: selectedRateData.courier.service_code,
        });

        await fetchData();
        closeModal();
        setActiveTab("shipments");
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        setFormErrors({ submit: message });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Mode update status pengiriman
    if (!selectedShipment?.id) {
      setFormErrors({ submit: "Shipment tidak ditemukan" });
      return;
    }

    if (
      (formData.status === "CANCELLED" || formData.status === "DELIVERED") &&
      formData.status !== selectedShipment.status
    ) {
      setPendingStatusConfirm({
        shipment: selectedShipment,
        nextStatus: formData.status,
      });
      return;
    }

    await executeShipmentStatusUpdate(selectedShipment.id, formData.status);
  };

  const getNextStatuses = (currentStatus: string): string[] => {
    const transitions: Record<string, string[]> = {
      PENDING: ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"],
      PROCESSING: ["PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"],
      SHIPPED: ["SHIPPED", "DELIVERED", "CANCELLED"],
      DELIVERED: ["DELIVERED"],
      CANCELLED: ["CANCELLED"],
    };
    return transitions[currentStatus] || [currentStatus];
  };

  const filterShipment = (shipment: Shipment) => {
    const query = searchQuery.toLowerCase();
    const matchesSearch =
      shipment.order.orderNumber.toLowerCase().includes(query) ||
      shipment.courier.toLowerCase().includes(query) ||
      (shipment.trackingNumber?.toLowerCase() || '').includes(query) ||
      shipment.order.user.name.toLowerCase().includes(query);
    const matchesStatus = statusFilter === "ALL" || shipment.status === statusFilter;
    return matchesSearch && matchesStatus;
  };

  const filteredShipments = Array.isArray(shipments)
    ? shipments.filter(filterShipment)
    : [];

  const shipmentsTotalPages = Math.max(
    1,
    Math.ceil(filteredShipments.length / SHIPMENTS_PER_PAGE),
  );
  const safeShipmentsPage = Math.min(shipmentsPage, shipmentsTotalPages);
  const shipmentsStart = (safeShipmentsPage - 1) * SHIPMENTS_PER_PAGE;
  const paginatedShipments = filteredShipments.slice(
    shipmentsStart,
    shipmentsStart + SHIPMENTS_PER_PAGE,
  );

  const paidOrdersTotalPages = Math.max(
    1,
    Math.ceil(paidOrders.length / PAID_ORDERS_PER_PAGE),
  );
  const safePaidOrdersPage = Math.min(paidOrdersPage, paidOrdersTotalPages);
  const paidOrdersStart = (safePaidOrdersPage - 1) * PAID_ORDERS_PER_PAGE;
  const paginatedPaidOrders = paidOrders.slice(
    paidOrdersStart,
    paidOrdersStart + PAID_ORDERS_PER_PAGE,
  );

  const shopSettingsHref = selectedOrderId
    ? `/florist/settings/shop?returnTo=${encodeURIComponent(`/florist/shipments?orderId=${selectedOrderId}`)}`
    : "/florist/settings/shop?returnTo=/florist/shipments";

  const tabs = [
    { id: "shipments", label: `Daftar Pengiriman (${shipments.length})` },
    { id: "create", label: `Buat Pengiriman (${paidOrders.length})` },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Masthead */}
      <section className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
          Pengiriman Customer
        </h1>
        <button
          type="button"
          disabled={isRefreshing || isLoading}
          onClick={() => void handleRefreshData()}
          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-sm bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
        >
          {isRefreshing && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          )}
          <span>Perbarui Status</span>
        </button>
      </section>

      <ShipmentStats
        shipments={shipments}
        paidOrdersCount={paidOrders.length}
      />

      <div className="flex flex-col gap-3.5 rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 shrink-0">
          <TabNavigation
            tabs={tabs}
            activeTab={activeTab}
            onChange={(tabId) => setActiveTab(tabId as "shipments" | "create")}
          />
        </div>

        {activeTab === "shipments" && (
          <ShipmentFilters
            statusFilter={statusFilter}
            onStatusChange={(value) => {
              setStatusFilter(value);
              setShipmentsPage(1);
            }}
            searchQuery={searchQuery}
            onSearchChange={(value) => {
              setSearchQuery(value);
              setShipmentsPage(1);
            }}
          />
        )}
      </div>

      {activeTab === "shipments" && (
        <DataStateWrapper
          isLoading={isLoading && shipments.length === 0}
          error={error}
          isEmpty={filteredShipments.length === 0}
          onRetry={fetchData}
          emptyTitle={
            searchQuery || statusFilter !== "ALL"
              ? "Tidak ada pengiriman yang sesuai filter"
              : "Belum ada pengiriman tercatat"
          }
          emptyDescription={
            searchQuery || statusFilter !== "ALL"
              ? "Coba sesuaikan kata kunci pencarian atau pilih status lainnya."
              : "Resi pengiriman akan muncul di sini setelah diterbitkan untuk pesanan yang telah lunas."
          }
        >
          <div className="space-y-4">
            <ShipmentTable
              shipments={paginatedShipments}
              onEdit={openEditModal}
            />
            {filteredShipments.length > SHIPMENTS_PER_PAGE && (
              <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-3.5 sm:flex-row">
                <p className="text-xs tabular-nums text-muted-foreground">
                  Menampilkan {shipmentsStart + 1}–
                  {Math.min(
                    shipmentsStart + SHIPMENTS_PER_PAGE,
                    filteredShipments.length,
                  )}{" "}
                  dari {filteredShipments.length} pengiriman
                </p>
                <Pagination
                  currentPage={safeShipmentsPage}
                  totalPages={shipmentsTotalPages}
                  onPageChange={(page) => {
                    setShipmentsPage(page);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  ariaLabel="Navigasi halaman pengiriman"
                />
              </div>
            )}
          </div>
        </DataStateWrapper>
      )}

      {activeTab === "create" && (
        <DataStateWrapper
          isLoading={ordersLoading}
          error={ordersError}
          isEmpty={paidOrders.length === 0}
          onRetry={fetchPaidOrders}
          emptyTitle="Semua pesanan lunas sudah memiliki resi"
          emptyDescription="Pesanan baru yang pembayarannya telah diverifikasi akan muncul di sini untuk dibuatkan resi pengiriman."
        >
          <div className="space-y-4">
            <OutgoingShipmentTable
              orders={paginatedPaidOrders}
              onCreateShipment={openCreateModal}
            />
            {paidOrders.length > PAID_ORDERS_PER_PAGE && (
              <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-3.5 sm:flex-row">
                <p className="text-xs tabular-nums text-muted-foreground">
                  Menampilkan {paidOrdersStart + 1}–
                  {Math.min(
                    paidOrdersStart + PAID_ORDERS_PER_PAGE,
                    paidOrders.length,
                  )}{" "}
                  dari {paidOrders.length} pesanan siap kirim
                </p>
                <Pagination
                  currentPage={safePaidOrdersPage}
                  totalPages={paidOrdersTotalPages}
                  onPageChange={(page) => {
                    setPaidOrdersPage(page);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  ariaLabel="Navigasi halaman buat pengiriman"
                />
              </div>
            )}
          </div>
        </DataStateWrapper>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        size="md"
        headerVariant="dark"
        title={
          modalMode === "create"
            ? "Terbitkan Resi Pengiriman"
            : "Perbarui Status Pengiriman"
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formErrors.submit && (
            <div
              role="alert"
              className="rounded-xl border border-error/20 bg-error/5 p-3 text-sm text-error"
            >
              {formErrors.submit}
            </div>
          )}

          {modalMode === "edit" && selectedShipment && (
            <>
              <dl className="space-y-2 rounded-xl border border-border bg-surface-container-low p-4 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">No. Pesanan</dt>
                  <dd className="break-all text-right font-mono font-bold text-foreground">
                    {selectedShipment.order.orderNumber}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">Customer</dt>
                  <dd className="break-words text-right font-semibold text-foreground">
                    {selectedShipment.order.user.name}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">Kurir &amp; Layanan</dt>
                  <dd className="break-words text-right font-semibold text-foreground">
                    {selectedShipment.courier}
                    {selectedShipment.service
                      ? ` · ${selectedShipment.service}`
                      : ""}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">Nomor Resi (AWB)</dt>
                  <dd className="break-all text-right font-mono font-semibold text-foreground">
                    {selectedShipment.trackingNumber || "-"}
                  </dd>
                </div>
              </dl>

              <div>
                <label
                  htmlFor="modal-shipment-status"
                  className="mb-2 block text-sm font-medium text-foreground"
                >
                  Status Pengiriman <span className="text-error">*</span>
                </label>
                <select
                  id="modal-shipment-status"
                  value={formData.status}
                  onChange={(e) =>
                    setFormData({ ...formData, status: e.target.value })
                  }
                  className="input-field"
                >
                  {getNextStatuses(selectedShipment.status || "").map(
                    (status) => (
                      <option key={status} value={status}>
                        {status === "PENDING"
                          ? "Menunggu Penjemputan (PENDING)"
                          : status === "PROCESSING"
                            ? "Sedang Dirakit / Diproses (PROCESSING)"
                            : status === "SHIPPED"
                              ? "Dalam Pengiriman (SHIPPED)"
                              : status === "DELIVERED"
                                ? "Telah Diterima Customer (DELIVERED)"
                                : status === "CANCELLED"
                                  ? "Dibatalkan (CANCELLED)"
                                  : status}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </>
          )}

          {modalMode === "create" && (
            <div className="space-y-3">
              {lockedCourier && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-xs">
                  <p className="font-semibold text-foreground">
                    Kurir Pilihan Customer (Terkunci)
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    <span className="font-semibold uppercase text-foreground">
                      {lockedCourier.courier} · {lockedCourier.service}
                    </span>{" "}
                    — ongkir{" "}
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatRupiah(lockedCourier.shippingCost)}
                    </span>{" "}
                    sudah dibayar customer saat checkout.
                  </p>
                </div>
              )}

              <p className="mb-2 block text-sm font-medium text-foreground">
                {lockedCourier
                  ? "Konfirmasi Layanan Kurir"
                  : "Pilih Kurir & Layanan Pengiriman"}{" "}
                <span className="text-error">*</span>
              </p>
              {isFetchingRates ? (
                <div className="flex items-center justify-center rounded-xl bg-surface-container-low p-8">
                  <Loader2
                    className="mr-2 h-5 w-5 animate-spin text-primary"
                    aria-hidden="true"
                  />
                  <span className="text-sm text-muted-foreground">
                    Mengambil tarif kurir...
                  </span>
                </div>
              ) : formErrors.rates ? (
                <div
                  role="alert"
                  className="space-y-3 rounded-xl border border-error/25 bg-error/5 p-4 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-error">
                      {formErrors.rates}
                    </p>
                    <p className="leading-relaxed text-muted-foreground">
                      Tombol penerbitan resi dinonaktifkan sementara karena tarif
                      live untuk
                      {lockedCourier
                        ? ` kurir pilihan customer (${lockedCourier.courier.toUpperCase()} · ${lockedCourier.service.toUpperCase()})`
                        : " layanan kurir"}{" "}
                      sedang tidak tersedia. Coba hitung ulang beberapa saat lagi
                      atau periksa alamat penjemputan toko Anda.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isFetchingRates || !selectedOrderId}
                      onClick={() => void fetchRates(selectedOrderId)}
                      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-sm border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50"
                    >
                      <span>Coba Lagi</span>
                    </button>
                    {/alamat|kode pos|toko|florist|pickup/i.test(
                      formErrors.rates,
                    ) && (
                      <Link
                        href={shopSettingsHref}
                        className="inline-flex min-h-9 items-center justify-center rounded-sm border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                      >
                        Atur Alamat Toko
                      </Link>
                    )}
                  </div>
                </div>
              ) : availableRates.length === 0 ? (
                <div
                  role="status"
                  className="space-y-3 rounded-xl border border-warning/25 bg-warning/5 p-4 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-warning">
                      Tarif kurir belum tersedia saat ini.
                    </p>
                    <p className="leading-relaxed text-muted-foreground">
                      Tombol penerbitan resi dinonaktifkan sementara karena tarif
                      live untuk
                      {lockedCourier
                        ? ` kurir pilihan customer (${lockedCourier.courier.toUpperCase()} · ${lockedCourier.service.toUpperCase()})`
                        : " layanan kurir"}{" "}
                      tidak ditemukan. Coba hitung ulang beberapa saat lagi atau
                      pastikan alamat penjemputan toko dan alamat customer sudah
                      dilengkapi kode pos.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isFetchingRates || !selectedOrderId}
                      onClick={() => void fetchRates(selectedOrderId)}
                      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-sm border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50"
                    >
                      <span>Coba Lagi</span>
                    </button>
                    <Link
                      href={shopSettingsHref}
                      className="inline-flex min-h-9 items-center justify-center rounded-sm border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                    >
                      Atur Alamat Toko
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {availableRates.map((rate) => {
                    const isSelected = selectedRate === rate.rate_id;
                    const priceDiff = lockedCourier
                      ? Math.round(rate.price) - lockedCourier.shippingCost
                      : 0;
                    return (
                      <label
                        key={rate.rate_id}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border-2 p-3.5 transition-colors ${
                          isSelected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card hover:border-foreground/30"
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <input
                            type="radio"
                            name="courier"
                            value={rate.rate_id}
                            checked={isSelected}
                            onChange={() => setSelectedRate(rate.rate_id)}
                            className="h-4 w-4 shrink-0 text-primary"
                          />
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold text-foreground">
                              {rate.courier.name} · {rate.courier.service_name}
                            </p>
                            <p className="break-words text-xs text-muted-foreground">
                              {rate.rate_name}
                            </p>
                            {lockedCourier && priceDiff !== 0 && (
                              <p className="mt-0.5 text-[11px] font-medium text-warning">
                                Tarif live berbeda{" "}
                                {priceDiff > 0 ? "+" : ""}
                                {formatRupiah(priceDiff)} dari ongkir checkout
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-semibold tabular-nums text-primary">
                            {formatRupiah(rate.price)}
                          </p>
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
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-4 sm:flex-row sm:gap-3">
            <button
              type="button"
              onClick={closeModal}
              className="btn-secondary min-h-10 flex-1 rounded-sm text-sm"
              disabled={isSubmitting}
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                isSubmitting ||
                (modalMode === "create" &&
                  (isFetchingRates || availableRates.length === 0 || !selectedRate))
              }
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-sm bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {isSubmitting
                  ? "Menyimpan..."
                  : modalMode === "create"
                    ? "Terbitkan Resi Pengiriman"
                    : "Simpan Perubahan"}
              </span>
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingStatusConfirm)}
        onClose={() => {
          if (!isSubmitting) setPendingStatusConfirm(null);
        }}
        onConfirm={() => {
          if (!pendingStatusConfirm) return;
          return executeShipmentStatusUpdate(
            pendingStatusConfirm.shipment.id,
            pendingStatusConfirm.nextStatus,
          );
        }}
        title={
          pendingStatusConfirm?.nextStatus === "CANCELLED"
            ? "Batalkan Pengiriman & Pesanan?"
            : "Tandai Pengiriman Selesai?"
        }
        description={
          pendingStatusConfirm?.nextStatus === "CANCELLED"
            ? `Membatalkan pengiriman untuk pesanan #${pendingStatusConfirm.shipment.order.orderNumber} akan membatalkan pengiriman sekaligus pesanan customer yang sudah lunas secara permanen dan tidak dapat dikembalikan.`
            : pendingStatusConfirm
              ? `Tandai pengiriman pesanan #${pendingStatusConfirm.shipment.order.orderNumber} telah diterima customer? Status selesai tidak dapat diubah kembali.`
              : ""
        }
        confirmLabel={
          pendingStatusConfirm?.nextStatus === "CANCELLED"
            ? "Ya, Batalkan Permanen"
            : "Ya, Tandai Diterima"
        }
        variant={
          pendingStatusConfirm?.nextStatus === "CANCELLED"
            ? "danger"
            : "default"
        }
        loading={isSubmitting}
      />
    </div>
  );
}

export default function FloristShipmentsPage() {
  return (
    <Suspense fallback={<LoadingSpinner message="Memuat pengiriman..." />}>
      <FloristShipmentsContent />
    </Suspense>
  );
}
