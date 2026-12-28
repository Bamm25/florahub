"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search, Loader2 } from "lucide-react";
import Modal from "@/components/forms/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import DataStateWrapper from "@/components/ui/DataStateWrapper";
import Pagination from "@/components/ui/Pagination";
import StatusBadge from "@/components/ui/StatusBadge";
import SupplierDeliveryStatus from "@/components/ui/SupplierDeliveryStatus";
import ShipmentTrackingModal from "@/components/ui/ShipmentTrackingModal";
import { formatRupiah, formatDateTime } from "@/lib/utils/formatters";
import {
  getSupplierStocksMarketplace,
  getDirectPurchaseShippingRates,
  purchaseSupplierStock,
  getDirectSaleSnapToken,
  confirmDirectPurchaseMidtrans,
  receiveDirectPurchase,
  getFloristStockPurchases,
  FloristStockPurchase,
  SupplierBiteshipRate,
  SupplierMarketplaceStock,
} from "@/lib/api/supplier";

const CATALOG_PER_PAGE = 9;
const PURCHASES_PER_PAGE = 10;

export default function FloristSupplierStocksPage() {
  const [stocks, setStocks] = useState<SupplierMarketplaceStock[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [catalogPage, setCatalogPage] = useState(1);
  const [purchasesPage, setPurchasesPage] = useState(1);
  const selectedVariety = "ALL";

  // Modal Pembelian Langsung
  const [isBuyModalOpen, setIsBuyModalOpen] = useState(false);
  const [selectedStock, setSelectedStock] =
    useState<SupplierMarketplaceStock | null>(null);
  const [buyQuantity, setBuyQuantity] = useState("50");
  const [shippingRates, setShippingRates] = useState<SupplierBiteshipRate[]>([]);
  const [selectedRateId, setSelectedRateId] = useState<string>("");
  const [shippingWeightGrams, setShippingWeightGrams] = useState<number | null>(null);
  const [isFetchingRates, setIsFetchingRates] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [ratesRetryTick, setRatesRetryTick] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [buySuccess, setBuySuccess] = useState<string | null>(null);
  const [purchases, setPurchases] = useState<FloristStockPurchase[]>([]);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [isLoadingPurchases, setIsLoadingPurchases] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [pendingReceivePurchase, setPendingReceivePurchase] =
    useState<FloristStockPurchase | null>(null);
  const [trackingPurchase, setTrackingPurchase] = useState<FloristStockPurchase | null>(null);
  const [activeTab, setActiveTab] = useState<"catalog" | "orders">("catalog");
  const [buyError, setBuyError] = useState<string | null>(null);

  const showBuySuccess = (message: string) => {
    setBuyError(null);
    setBuySuccess(message);
  };

  const showBuyError = (message: string) => {
    setBuySuccess(null);
    setBuyError(message);
  };

  const fetchStocks = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getSupplierStocksMarketplace({
        search: searchQuery,
        variety: selectedVariety,
      });
      setStocks(res.stocks);
      setTotalCount(res.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat pasokan supplier",
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => fetchStocks());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchPurchases = async () => {
    setIsLoadingPurchases(true);
    try {
      setPurchaseError(null);
      setPurchases(await getFloristStockPurchases());
    } catch (err) {
      setPurchaseError(err instanceof Error ? err.message : "Gagal memuat pesanan");
    } finally {
      setIsLoadingPurchases(false);
    }
  };

  useEffect(() => { void Promise.resolve().then(() => fetchPurchases()); }, []);

  const openPayment = async (id: string) => {
    try {
      setPayingId(id);
      if (!window.snap) throw new Error("Layanan pembayaran belum siap. Muat ulang halaman dan coba lagi.");
      const { snapToken } = await getDirectSaleSnapToken(id);
      window.snap.pay(snapToken, {
        onSuccess: async (result: { transaction_id?: string; order_id?: string }) => {
          try {
            await confirmDirectPurchaseMidtrans(id, result?.transaction_id || result?.order_id);
            showBuySuccess("Pembayaran berhasil diverifikasi! Pesanan Anda kini berstatus Lunas.");
          } catch {
            showBuySuccess("Pembayaran diterima. Klik 'Cek Status Pembayaran' jika status belum berubah.");
          }
          setActiveTab("orders");
          void fetchPurchases();
        },
        onPending: () => {
          showBuySuccess("Pembayaran masih menunggu penyelesaian. Selesaikan sesuai instruksi yang muncul.");
          setActiveTab("orders");
          void fetchPurchases();
        },
        onError: () => {
          showBuyError("Pembayaran gagal atau dibatalkan.");
          void fetchPurchases();
        },
        onClose: () => {
          void fetchPurchases();
        },
      });
    } catch (err) {
      showBuyError(err instanceof Error ? err.message : "Gagal membuka pembayaran");
      setActiveTab("orders");
    } finally {
      setPayingId(null);
    }
  };

  const handleCheckStatus = async (id: string) => {
    try {
      setCheckingId(id);
      setBuyError(null);
      setBuySuccess(null);
      await confirmDirectPurchaseMidtrans(id);
      showBuySuccess("Status pembayaran berhasil diverifikasi! Pesanan Anda kini Lunas.");
      await fetchPurchases();
    } catch (err) {
      showBuyError(err instanceof Error ? err.message : "Pembayaran belum terverifikasi.");
    } finally {
      setCheckingId(null);
    }
  };

  const handleConfirmReceivePurchase = async () => {
    if (!pendingReceivePurchase) return;
    const purchase = pendingReceivePurchase;
    try {
      setReceivingId(purchase.id);
      setBuyError(null);
      setBuySuccess(null);
      await receiveDirectPurchase(purchase.id);
      showBuySuccess(
        `Bunga ${purchase.stock.name} berhasil dikonfirmasi diterima! Stok telah otomatis ditambahkan ke inventaris florist Anda.`,
      );
      await fetchPurchases();
    } catch (err) {
      showBuyError(
        err instanceof Error
          ? err.message
          : "Gagal mengonfirmasi penerimaan bunga",
      );
    } finally {
      setReceivingId(null);
      setPendingReceivePurchase(null);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCatalogPage(1);
    fetchStocks();
  };

  const catalogTotalPages = Math.max(
    1,
    Math.ceil(stocks.length / CATALOG_PER_PAGE),
  );
  const safeCatalogPage = Math.min(catalogPage, catalogTotalPages);
  const catalogStart = (safeCatalogPage - 1) * CATALOG_PER_PAGE;
  const paginatedStocks = stocks.slice(
    catalogStart,
    catalogStart + CATALOG_PER_PAGE,
  );

  const purchasesTotalPages = Math.max(
    1,
    Math.ceil(purchases.length / PURCHASES_PER_PAGE),
  );
  const safePurchasesPage = Math.min(purchasesPage, purchasesTotalPages);
  const purchasesStart = (safePurchasesPage - 1) * PURCHASES_PER_PAGE;
  const paginatedPurchases = purchases.slice(
    purchasesStart,
    purchasesStart + PURCHASES_PER_PAGE,
  );

  const openBuyModal = (stock: SupplierMarketplaceStock) => {
    setSelectedStock(stock);
    setBuyQuantity(String(Math.min(50, stock.quantity)));
    setShippingRates([]);
    setSelectedRateId("");
    setShippingWeightGrams(null);
    setIsFetchingRates(false);
    setRatesError(null);
    setBuySuccess(null);
    setBuyError(null);
    setIsBuyModalOpen(true);
  };

  useEffect(() => {
    if (!isBuyModalOpen || !selectedStock) return;
    const qty = Number(buyQuantity);
    if (!Number.isSafeInteger(qty) || qty <= 0 || qty > selectedStock.quantity) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsFetchingRates(true);
      setRatesError(null);
      try {
        const quote = await getDirectPurchaseShippingRates(
          selectedStock.id,
          qty,
        );
        if (cancelled) return;
        setShippingRates(quote.rates);
        setShippingWeightGrams(quote.weightInGrams);
        setSelectedRateId((current) =>
          quote.rates.some((rate) => rate.rate_id === current)
            ? current
            : quote.cheapest?.rate_id || quote.rates[0]?.rate_id || "",
        );
      } catch (err) {
        if (cancelled) return;
        setShippingRates([]);
        setSelectedRateId("");
        setShippingWeightGrams(null);
        setRatesError(
          err instanceof Error
            ? err.message
            : "Gagal memuat tarif pengiriman kurir",
        );
      } finally {
        if (!cancelled) setIsFetchingRates(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isBuyModalOpen, selectedStock, buyQuantity, ratesRetryTick]);

  const selectedShippingRate =
    shippingRates.find((rate) => rate.rate_id === selectedRateId) ?? null;

  const handleBuySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStock) return;

    const qty = Number(buyQuantity);
    if (!Number.isSafeInteger(qty) || qty <= 0) {
      showBuyError("Kuantitas harus berupa angka positif");
      return;
    }

    if (qty > selectedStock.quantity) {
      showBuyError(`Stok kebun tidak mencukupi (tersedia: ${selectedStock.quantity} tangkai)`);
      return;
    }

    if (!selectedShippingRate) {
      showBuyError("Pilih kurir pengiriman terlebih dahulu.");
      return;
    }

    try {
      setIsSubmitting(true);
      setBuyError(null);
      setBuySuccess(null);
      const transaction = await purchaseSupplierStock(selectedStock.id, qty, {
        courier: selectedShippingRate.courier.code,
        service: selectedShippingRate.courier.service_code,
      });
      showBuySuccess(`Pesanan ${qty} tangkai ${selectedStock.name} dibuat. Pembayaran belum lunas; silakan lanjutkan pembayaran.`);
      void fetchStocks();
      void fetchPurchases();
      setIsBuyModalOpen(false);
      setActiveTab("orders");
      await openPayment(transaction.id);
    } catch (err) {
      showBuyError(
        err instanceof Error ? err.message : "Gagal melakukan pembelian stok",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Masthead */}
      <section className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Pasokan Kebun
          </h1>
          <p className="mt-1.5 text-xs tabular-nums text-white/65">
            {totalCount} jenis bunga siap pesan dari petani mitra
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void fetchStocks();
            void fetchPurchases();
          }}
          disabled={isLoading || isLoadingPurchases}
          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-sm bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
        >
          {(isLoading || isLoadingPurchases) && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          )}
          <span>Perbarui Data</span>
        </button>
      </section>

      {/* Toolbar Tab & Pencarian */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div
          role="group"
          aria-label="Tampilan pasokan kebun"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            aria-pressed={activeTab === "catalog"}
            onClick={() => setActiveTab("catalog")}
            className={`min-h-10 rounded-sm border px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === "catalog"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
            }`}
          >
            Katalog Stok Kebun
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "orders"}
            onClick={() => {
              setActiveTab("orders");
              void fetchPurchases();
            }}
            className={`min-h-10 rounded-sm border px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === "orders"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
            }`}
          >
            Pesanan Saya ({purchases.length})
          </button>
        </div>

        {activeTab === "catalog" && (
          <form
            onSubmit={handleSearchSubmit}
            className="flex w-full items-center gap-2 sm:max-w-md"
          >
            <div className="relative flex-1">
              <Search
                className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari bunga atau kebun supplier"
                placeholder="Cari bunga, varietas, atau kebun supplier..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCatalogPage(1);
                }}
                className="input-field w-full py-2 pl-9 text-xs"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-card px-4 text-xs font-semibold text-foreground transition-colors hover:border-foreground/30 hover:bg-surface-container-low"
            >
              Cari
            </button>
          </form>
        )}
      </div>

      {activeTab === "orders" && (
        <section className="space-y-4" aria-label="Riwayat pembelian pasokan">
          {buySuccess && (
            <div
              role="status"
              className="rounded-xl border border-success/30 bg-success/10 p-3.5 text-xs font-medium text-success"
            >
              {buySuccess}
            </div>
          )}
          {buyError && (
            <div
              role="alert"
              className="rounded-xl border border-error/30 bg-error/5 p-3.5 text-xs font-medium text-error"
            >
              {buyError}
            </div>
          )}
          {purchaseError && (
            <div role="alert" className="text-xs text-error">
              {purchaseError}{" "}
              <button
                onClick={() => void fetchPurchases()}
                type="button"
                className="font-semibold underline"
              >
                Coba lagi
              </button>
            </div>
          )}
          {isLoadingPurchases && purchases.length === 0 && (
            <p role="status" className="text-xs text-muted-foreground">
              Memuat riwayat pesanan...
            </p>
          )}
          {!isLoadingPurchases && !purchaseError && purchases.length === 0 && (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center">
              <p className="text-sm font-semibold text-foreground">
                Belum ada pesanan stok kebun
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pilih bunga dari tab Katalog Stok Kebun untuk melakukan pengadaan bahan baku.
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {paginatedPurchases.map((order) => (
              <article
                key={order.id}
                className="flex min-w-0 flex-col justify-between space-y-3 rounded-2xl border border-border bg-surface p-4 text-sm sm:p-5"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      {order.stock.image ? (
                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-container-low">
                          <Image
                            src={order.stock.image}
                            alt={order.stock.name}
                            fill
                            unoptimized
                            className="object-cover"
                          />
                        </div>
                      ) : null}
                      <div className="min-w-0">
                        <p className="break-words font-bold text-foreground">
                          {order.stock.name} ·{" "}
                          <span className="tabular-nums">
                            {order.quantity} {order.stock.unit || "tangkai"}
                          </span>
                        </p>
                        <p className="mt-0.5 break-words text-xs text-muted-foreground">
                          {order.stock.supplier?.name} ·{" "}
                          <span className="font-mono">
                            #{order.id.slice(-8).toUpperCase()}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {order.biteshipOrderId ? (
                        <SupplierDeliveryStatus
                          status={order.status}
                          booked
                          courier={order.courier}
                          trackingNumber={order.trackingNumber}
                          bookedAt={order.shippedAt}
                          deliveredAt={order.deliveredAt}
                        />
                      ) : (
                        <StatusBadge
                          status={order.status}
                          variant="shipment"
                          size="sm"
                        />
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t border-border pt-2.5 text-xs">
                    {order.quotedShippingCost != null &&
                      order.quotedShippingCost > 0 && (
                        <>
                          <div className="flex justify-between gap-2 text-muted-foreground">
                            <span>Subtotal Bunga</span>
                            <span className="shrink-0 tabular-nums text-foreground">
                              {formatRupiah(order.totalPrice)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2 text-muted-foreground">
                            <span className="min-w-0 break-words">
                              Ongkir
                              {order.selectedCourier && order.selectedService
                                ? ` (${order.selectedCourier.toUpperCase()} · ${order.selectedService.toUpperCase()})`
                                : ""}
                            </span>
                            <span className="shrink-0 tabular-nums text-foreground">
                              {formatRupiah(order.quotedShippingCost)}
                            </span>
                          </div>
                        </>
                      )}
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="tabular-nums text-muted-foreground">
                        Dipesan{" "}
                        <time dateTime={order.createdAt}>
                          {formatDateTime(order.createdAt)}
                        </time>
                      </span>
                      <span className="text-base font-bold tabular-nums text-foreground">
                        {formatRupiah(
                          order.totalPrice + (order.quotedShippingCost ?? 0),
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {order.status === "PENDING" && (
                  <div className="space-y-2 border-t border-border pt-2">
                    <p className="text-xs text-warning">
                      Menunggu pembayaran.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={payingId === order.id}
                        onClick={() => openPayment(order.id)}
                        className="inline-flex min-h-10 items-center justify-center rounded-sm bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:min-h-8"
                      >
                        {payingId === order.id ? "Menyiapkan pembayaran..." : "Bayar Sekarang"}
                      </button>
                      <button
                        type="button"
                        disabled={checkingId === order.id}
                        onClick={() => handleCheckStatus(order.id)}
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-sm border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container disabled:opacity-50 sm:min-h-8"
                      >
                        {checkingId === order.id && (
                          <Loader2 className="h-3 w-3 animate-spin text-primary" aria-hidden="true" />
                        )}
                        <span>Cek Status Pembayaran</span>
                      </button>
                    </div>
                  </div>
                )}

                {order.status === "PAID" && !order.biteshipOrderId && (
                  <div className="border-t border-border pt-2">
                    <p className="text-xs font-medium text-primary">
                      Lunas · Menunggu pengiriman supplier.
                    </p>
                  </div>
                )}

                {(order.biteshipOrderId ||
                  order.trackingNumber ||
                  order.courier ||
                  order.status === "SHIPPED") && (
                  <div className="space-y-2 border-t border-border pt-2">
                    {!order.biteshipOrderId &&
                      (order.courier || order.trackingNumber) && (
                        <div className="break-all font-mono text-[11px] text-muted-foreground">
                          {order.courier && (
                            <span className="font-semibold text-foreground">
                              {order.courier}
                            </span>
                          )}
                          {order.trackingNumber && (
                            <span>
                              {order.courier ? " · " : ""}Resi:{" "}
                              {order.trackingNumber}
                            </span>
                          )}
                        </div>
                      )}
                    <div className="flex flex-wrap gap-2">
                      {Boolean(order.biteshipOrderId) && (
                        <button
                          type="button"
                          onClick={() => setTrackingPurchase(order)}
                          className="inline-flex min-h-10 items-center justify-center rounded-sm border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 sm:min-h-8"
                        >
                          Lacak Posisi Bunga
                        </button>
                      )}
                      {(order.biteshipOrderId ||
                        order.trackingNumber ||
                        order.courier) && (
                        <a
                          href={`/api/supplier/shipments/${order.id}/label`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low sm:min-h-8"
                          title="Cetak Label Pengiriman AWB"
                        >
                          Label
                        </a>
                      )}

                      {order.status === "SHIPPED" && (
                        <button
                          type="button"
                          disabled={receivingId === order.id}
                          onClick={() => setPendingReceivePurchase(order)}
                          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:min-h-8"
                        >
                          {receivingId === order.id && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          )}
                          <span>Konfirmasi Bunga Diterima</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {order.status === "DELIVERED" && (
                  <p className="pt-1 text-xs font-medium text-foreground">
                    Diterima · Stok telah masuk inventori.
                  </p>
                )}
                {order.status === "CANCELLED" && (
                  <p className="text-xs text-error pt-1">Pesanan dibatalkan.</p>
                )}
              </article>
            ))}
          </div>

          {purchases.length > PURCHASES_PER_PAGE && (
            <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-3.5 sm:flex-row">
              <p className="text-xs tabular-nums text-muted-foreground">
                Menampilkan {purchasesStart + 1}–
                {Math.min(purchasesStart + PURCHASES_PER_PAGE, purchases.length)}{" "}
                dari {purchases.length} pesanan
              </p>
              <Pagination
                currentPage={safePurchasesPage}
                totalPages={purchasesTotalPages}
                onPageChange={(page) => {
                  setPurchasesPage(page);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                ariaLabel="Navigasi halaman pesanan pasokan kebun"
              />
            </div>
          )}
        </section>
      )}
      {activeTab === "catalog" && (
        <DataStateWrapper
          isLoading={isLoading && stocks.length === 0}
          error={error}
          isEmpty={stocks.length === 0}
          emptyTitle="Belum ada pasokan bunga yang tersedia"
          emptyDescription="Supplier belum mendaftarkan katalog stok bunga ready stock saat ini."
          onRetry={fetchStocks}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {paginatedStocks.map((stock) => (
                <article
                  key={stock.id}
                  className="m-card group flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface transition-colors hover:border-foreground/30"
                >
                  <div>
                    <div className="relative h-44 w-full overflow-hidden bg-surface-container-low">
                      {stock.image ? (
                        <Image
                          src={stock.image}
                          alt={stock.name}
                          fill
                          unoptimized
                          className="m-zoom object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center font-display text-4xl italic text-primary/40">
                          {stock.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div className="p-5 pb-0">
                      <div>
                        <h3 className="text-base font-bold text-foreground">
                          {stock.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Varietas: {stock.variety}
                        </p>
                      </div>

                      <dl className="mt-4 space-y-2 border-t border-border pt-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-muted-foreground">Kebun Mitra</dt>
                          <dd className="font-semibold text-foreground">
                            {stock.supplier.name}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-muted-foreground">Lokasi</dt>
                          <dd className="truncate text-right text-foreground">
                            {stock.location} ({stock.supplier.city})
                          </dd>
                        </div>
                        <div className="flex justify-between pt-1.5">
                          <dt className="text-muted-foreground">Stok Tersedia</dt>
                          <dd className="font-bold tabular-nums text-foreground">
                            {stock.quantity.toLocaleString("id-ID")} {stock.unit}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between">
                          <dt className="text-muted-foreground">Harga Satuan</dt>
                          <dd className="text-sm font-bold tabular-nums text-foreground">
                            {formatRupiah(stock.pricePerUnit)} / {stock.unit}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="p-5 pt-4">
                    <button
                      type="button"
                      onClick={() => openBuyModal(stock)}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary py-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      Beli Pasokan
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {stocks.length > CATALOG_PER_PAGE && (
              <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-3.5 sm:flex-row">
                <p className="text-xs tabular-nums text-muted-foreground">
                  Menampilkan {catalogStart + 1}–
                  {Math.min(catalogStart + CATALOG_PER_PAGE, stocks.length)} dari{" "}
                  {stocks.length} stok kebun
                </p>
                <Pagination
                  currentPage={safeCatalogPage}
                  totalPages={catalogTotalPages}
                  onPageChange={(page) => {
                    setCatalogPage(page);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  ariaLabel="Navigasi halaman katalog stok kebun"
                />
              </div>
            )}
          </div>
        </DataStateWrapper>
      )}

      {/* MODAL BELI PASOKAN BUNGA LANGSUNG */}
      <Modal
        isOpen={isBuyModalOpen && Boolean(selectedStock)}
        onClose={() => setIsBuyModalOpen(false)}
        headerVariant="dark"
        title="Beli Bunga Langsung"
        subtitle={
          selectedStock
            ? `${selectedStock.name} · ${selectedStock.supplier.name}`
            : undefined
        }
        size="sm"
      >
        {selectedStock && (
          <form onSubmit={handleBuySubmit} className="space-y-4">
            {buyError && (
              <div
                role="alert"
                className="rounded-xl border border-error/30 bg-error/5 p-3 text-xs text-error"
              >
                {buyError}
              </div>
            )}

            <div className="space-y-3 rounded-xl border border-border bg-surface-container-low p-3.5 text-xs">
              <div className="flex items-center gap-3">
                {selectedStock.image && (
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-surface">
                    <Image
                      src={selectedStock.image}
                      alt={selectedStock.name}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-foreground">{selectedStock.name}</p>
                  <p className="mt-0.5 text-muted-foreground">
                    Varietas: {selectedStock.variety} · {selectedStock.supplier.name}
                  </p>
                </div>
              </div>
              <dl className="space-y-1.5 border-t border-border pt-2.5">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Harga Satuan</dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    {formatRupiah(selectedStock.pricePerUnit)} /{" "}
                    {selectedStock.unit}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Maksimal Pesan</dt>
                  <dd className="font-bold tabular-nums text-foreground">
                    {selectedStock.quantity.toLocaleString("id-ID")}{" "}
                    {selectedStock.unit}
                  </dd>
                </div>
              </dl>
            </div>

            <div>
              <label
                htmlFor="buy-stock-quantity"
                className="block text-xs font-semibold text-foreground"
              >
                Jumlah Tangkai yang Dibeli <span className="text-error">*</span>
              </label>
              <input
                id="buy-stock-quantity"
                type="number"
                min="1"
                max={selectedStock.quantity}
                required
                value={buyQuantity}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setBuyQuantity(nextVal);
                  const nextQty = Number(nextVal);
                  if (
                    !Number.isSafeInteger(nextQty) ||
                    nextQty <= 0 ||
                    nextQty > selectedStock.quantity
                  ) {
                    setShippingRates([]);
                    setSelectedRateId("");
                    setShippingWeightGrams(null);
                    setRatesError(null);
                  }
                }}
                className="input-field mt-1 w-full text-xs font-semibold tabular-nums"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">
                  Pilih Kurir Pengiriman <span className="text-error">*</span>
                </p>
                {shippingWeightGrams != null && (
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    Berat {(shippingWeightGrams / 1000).toFixed(1)} kg
                  </span>
                )}
              </div>

              {isFetchingRates ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-container-low py-5 text-xs text-muted-foreground">
                  <Loader2
                    className="h-4 w-4 animate-spin text-primary"
                    aria-hidden="true"
                  />
                  <span>Menghitung tarif kurir dari kebun...</span>
                </div>
              ) : ratesError ? (
                <div
                  role="alert"
                  className="space-y-2.5 rounded-xl border border-error/30 bg-error/5 p-3 text-xs text-error"
                >
                  <p className="font-medium">{ratesError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isFetchingRates}
                      onClick={() => {
                        setRatesError(null);
                        setIsFetchingRates(true);
                        setRatesRetryTick((prev) => prev + 1);
                      }}
                      className="inline-flex min-h-8 items-center justify-center rounded-sm border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50"
                    >
                      Coba Lagi
                    </button>
                    {/alamat|kode pos|toko|florist|pickup/i.test(ratesError) && (
                      <Link
                        href="/florist/settings/shop?returnTo=/florist/supplier-stocks"
                        className="inline-flex min-h-8 items-center justify-center rounded-sm border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                      >
                        Atur Alamat Toko
                      </Link>
                    )}
                  </div>
                </div>
              ) : shippingRates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                  Masukkan jumlah tangkai valid untuk memuat tarif kurir.
                </div>
              ) : (
                <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                  {shippingRates.map((rate) => {
                    const isSelected = selectedRateId === rate.rate_id;
                    return (
                      <label
                        key={rate.rate_id}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                          isSelected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card hover:bg-surface-container-low"
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <input
                            type="radio"
                            name="b2b_courier_rate"
                            value={rate.rate_id}
                            checked={isSelected}
                            onChange={() => setSelectedRateId(rate.rate_id)}
                            className="shrink-0 text-primary focus:ring-primary"
                          />
                          <div className="min-w-0">
                            <p className="break-words text-xs font-bold text-foreground">
                              {rate.courier.name} · {rate.courier.service_name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Estimasi {rate.estimated_days}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-bold tabular-nums text-primary">
                          {formatRupiah(rate.price)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <dl className="space-y-1.5 rounded-xl border border-border bg-surface p-3 text-xs">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal Bunga</dt>
                <dd className="font-semibold tabular-nums text-foreground">
                  {formatRupiah(
                    (parseInt(buyQuantity, 10) || 0) * selectedStock.pricePerUnit,
                  )}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Ongkos Kirim</dt>
                <dd className="font-semibold tabular-nums text-foreground">
                  {selectedShippingRate
                    ? formatRupiah(selectedShippingRate.price)
                    : "-"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-2">
                <dt className="font-semibold text-foreground">Total Bayar</dt>
                <dd className="text-base font-bold tabular-nums text-foreground">
                  {formatRupiah(
                    (parseInt(buyQuantity, 10) || 0) * selectedStock.pricePerUnit +
                      (selectedShippingRate?.price ?? 0),
                  )}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-3 sm:flex-row sm:justify-end sm:gap-3">
              <button
                type="button"
                onClick={() => setIsBuyModalOpen(false)}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low sm:w-auto"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  isSubmitting || isFetchingRates || !selectedShippingRate
                }
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
              >
                {isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>Buat Pesanan & Lanjut Bayar</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
      {/* MODAL PELACAKAN PENGIRIMAN PASOKAN UNTUK FLORIST */}
      {trackingPurchase && (
        <ShipmentTrackingModal
          isOpen={Boolean(trackingPurchase)}
          onClose={() => setTrackingPurchase(null)}
          shipmentId={trackingPurchase.id}
          orderNumber={`SO-${trackingPurchase.id.slice(-8).toUpperCase()}`}
          orderType="DIRECT_SALE"
          courierName={trackingPurchase.courier}
          trackingNumber={trackingPurchase.trackingNumber}
          currentStatus={trackingPurchase.status}
          recipientName="Toko Bunga Florist"
          shippedAt={trackingPurchase.shippedAt}
          deliveredAt={trackingPurchase.deliveredAt}
          userRole="FLORIST"
          onStatusUpdated={() => {
            void fetchPurchases();
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingReceivePurchase)}
        onClose={() => setPendingReceivePurchase(null)}
        onConfirm={handleConfirmReceivePurchase}
        title="Konfirmasi Penerimaan Bunga"
        description={
          pendingReceivePurchase
            ? `Pastikan bunga "${pendingReceivePurchase.stock.name}" (${pendingReceivePurchase.quantity} ${pendingReceivePurchase.stock.unit || "tangkai"}) sudah diterima secara fisik dengan baik. Setelah dikonfirmasi, stok akan langsung ditambahkan ke inventaris florist Anda.`
            : ""
        }
        confirmLabel="Konfirmasi Diterima"
        loading={Boolean(receivingId)}
      />
    </div>
  );
}
