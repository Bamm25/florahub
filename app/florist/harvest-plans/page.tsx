"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import Modal from "@/components/forms/Modal";
import SearchInput from "@/components/ui/SearchInput";
import DataStateWrapper from "@/components/ui/DataStateWrapper";
import Pagination from "@/components/ui/Pagination";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import AnnouncementCard from "@/components/florist/AnnouncementCard";
import PreOrderTable, { PreOrder } from "@/components/florist/PreOrderTable";
import PreOrderModal from "@/components/florist/PreOrderModal";
import { fetchPaginatedCollection } from "@/lib/fetchPaginatedCollection";
import { formatRupiah } from "@/lib/utils/formatters";
import {
  getPreOrderDepositSnapToken,
  getPreOrderFinalSnapToken,
  getPreOrderShippingRates,
  confirmPreOrderDepositMidtrans,
  confirmPreOrderFinalMidtrans,
  receivePreOrder,
  type SupplierBiteshipRate,
} from "@/lib/api/supplier";

interface HarvestAnnouncement {
  id: string;
  flowerName: string;
  variety: string | null;
  estimatedQuantity: number;
  pricePerUnit: number;
  harvestDate: string;
  announceDate: string;
  description: string | null;
  location: string | null;
  image: string | null;
  isActive: boolean;
  supplier: {
    id: string;
    name: string;
    email: string;
  };
  _count: {
    preOrders: number;
  };
  totalReservedQuantity?: number;
}

const ANNOUNCEMENTS_PER_PAGE = 9;
const PREORDERS_PER_PAGE = 10;

export default function FloristHarvestPlansPage() {
  const [announcements, setAnnouncements] = useState<HarvestAnnouncement[]>([]);
  const [myPreOrders, setMyPreOrders] = useState<PreOrder[]>([]);
  const [isLoadingAnnouncements, setIsLoadingAnnouncements] = useState(true);
  const [isLoadingPreOrders, setIsLoadingPreOrders] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preOrdersError, setPreOrdersError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [announcementsPage, setAnnouncementsPage] = useState(1);
  const [preOrdersPage, setPreOrdersPage] = useState(1);
  const [activeTab, setActiveTab] = useState<"browse" | "my-orders">("browse");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] =
    useState<HarvestAnnouncement | null>(null);

  // State loading saat menyiapkan pembayaran dan umpan balik non-blocking
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [checkingPaymentId, setCheckingPaymentId] = useState<string | null>(
    null,
  );
  const [feedback, setFeedback] = useState<{ type: "status" | "error"; message: string } | null>(null);
  const [pendingReceiveOrder, setPendingReceiveOrder] = useState<PreOrder | null>(null);

  // Modal pelunasan pre-order + pilih kurir pengiriman
  const [finalPayOrder, setFinalPayOrder] = useState<PreOrder | null>(null);
  const [finalRates, setFinalRates] = useState<SupplierBiteshipRate[]>([]);
  const [selectedFinalRateId, setSelectedFinalRateId] = useState<string>("");
  const [finalWeightGrams, setFinalWeightGrams] = useState<number | null>(null);
  const [isLoadingFinalRates, setIsLoadingFinalRates] = useState(false);
  const [finalRatesError, setFinalRatesError] = useState<string | null>(null);
  const [finalPayError, setFinalPayError] = useState<string | null>(null);

  const handlePayDepositMidtrans = async (order: PreOrder) => {
    setFeedback(null);
    try {
      setPayingOrderId(order.id);
      const res = await getPreOrderDepositSnapToken(order.id);

      if (typeof window !== "undefined" && window.snap) {
        window.snap.pay(res.snapToken, {
          onSuccess: async (result: MidtransTransactionResult) => {
            try {
              await confirmPreOrderDepositMidtrans(
                order.id,
                result?.transaction_id || result?.order_id,
              );
              await fetchData();
              setFeedback({
                type: "status",
                message:
                  "Pembayaran DP 50% berhasil! DP terverifikasi dan status pesanan telah diperbarui.",
              });
            } catch {
              await fetchData();
              setFeedback({
                type: "error",
                message:
                  "Pembayaran belum dapat diverifikasi. Klik 'Cek Status Pembayaran' untuk mengecek ulang status transaksi.",
              });
            }
          },
          onPending: async () => {
            setFeedback({
              type: "status",
              message:
                "Pembayaran sedang diproses / menunggu transfer Virtual Account.",
            });
            await fetchData();
          },
          onError: () => {
            setFeedback({
              type: "error",
              message:
                "Pembayaran gagal atau dibatalkan. Pesanan belum lunas.",
            });
            void fetchMyPreOrders();
          },
          onClose: () => {
            void fetchMyPreOrders();
          },
        });
      } else {
        setFeedback({
          type: "error",
          message: "Layanan pembayaran belum siap. Silakan muat ulang halaman.",
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Gagal memulai pembayaran DP",
      });
    } finally {
      setPayingOrderId(null);
    }
  };

  const fetchFinalShippingRates = async (order: PreOrder) => {
    setFinalRates([]);
    setSelectedFinalRateId("");
    setFinalWeightGrams(null);
    setFinalRatesError(null);
    setFinalPayError(null);
    setIsLoadingFinalRates(true);
    try {
      const quote = await getPreOrderShippingRates(order.id);
      setFinalRates(quote.rates);
      setFinalWeightGrams(quote.weightInGrams);
      const preferred =
        order.selectedCourier && order.selectedService
          ? quote.rates.find(
              (r) =>
                r.courier.code.toLowerCase() ===
                  order.selectedCourier!.toLowerCase() &&
                r.courier.service_code.toLowerCase() ===
                  order.selectedService!.toLowerCase(),
            )
          : undefined;
      setSelectedFinalRateId(
        preferred?.rate_id ||
          quote.cheapest?.rate_id ||
          quote.rates[0]?.rate_id ||
          "",
      );
    } catch (err) {
      setFinalRatesError(
        err instanceof Error
          ? err.message
          : "Gagal menghitung tarif kurir pengiriman",
      );
    } finally {
      setIsLoadingFinalRates(false);
    }
  };

  const openFinalPaymentModal = async (order: PreOrder) => {
    setFeedback(null);
    setFinalPayError(null);
    setFinalPayOrder(order);
    await fetchFinalShippingRates(order);
  };

  const closeFinalPaymentModal = () => {
    if (payingOrderId) return;
    setFinalPayOrder(null);
    setFinalPayError(null);
  };

  const selectedFinalRate =
    finalRates.find((r) => r.rate_id === selectedFinalRateId) ?? null;

  const handlePayFinalMidtrans = async () => {
    if (!finalPayOrder || !selectedFinalRate) return;
    const order = finalPayOrder;
    setFeedback(null);
    setFinalPayError(null);
    try {
      setPayingOrderId(order.id);
      const res = await getPreOrderFinalSnapToken(order.id, {
        courier: selectedFinalRate.courier.code,
        service: selectedFinalRate.courier.service_code,
      });

      if (typeof window !== "undefined" && window.snap) {
        setFinalPayOrder(null);
        setFinalPayError(null);
        window.snap.pay(res.snapToken, {
          onSuccess: async (result: MidtransTransactionResult) => {
            try {
              await confirmPreOrderFinalMidtrans(
                order.id,
                result?.transaction_id || result?.order_id,
              );
              await fetchData();
              setFeedback({
                type: "status",
                message:
                  "Pelunasan berhasil terverifikasi! Supplier akan menyiapkan pengiriman kurir.",
              });
            } catch {
              await fetchData();
              setFeedback({
                type: "error",
                message:
                  "Pembayaran belum dapat diverifikasi. Klik 'Cek Status Pembayaran' untuk mengecek ulang status transaksi.",
              });
            }
          },
          onPending: async () => {
            setFeedback({
              type: "status",
              message:
                "Pembayaran sedang diproses / menunggu transfer Virtual Account.",
            });
            await fetchData();
          },
          onError: () => {
            setFeedback({
              type: "error",
              message:
                "Pembayaran gagal atau dibatalkan. Pesanan belum lunas.",
            });
            void fetchMyPreOrders();
          },
          onClose: () => {
            void fetchMyPreOrders();
          },
        });
      } else {
        setFinalPayError(
          "Layanan pembayaran belum siap. Silakan muat ulang halaman.",
        );
      }
    } catch (err) {
      setFinalPayError(
        err instanceof Error ? err.message : "Gagal memulai pelunasan",
      );
    } finally {
      setPayingOrderId(null);
    }
  };

  const handleCheckPreOrderStatus = async (
    order: PreOrder,
    phase: "DEPOSIT" | "FINAL",
  ) => {
    setFeedback(null);
    setCheckingPaymentId(order.id);
    try {
      if (phase === "DEPOSIT") {
        await confirmPreOrderDepositMidtrans(order.id);
        await fetchData();
        setFeedback({
          type: "status",
          message:
            "Pembayaran DP 50% berhasil diverifikasi! Status pre-order telah diperbarui.",
        });
      } else {
        await confirmPreOrderFinalMidtrans(order.id);
        await fetchData();
        setFeedback({
          type: "status",
          message:
            "Pelunasan pre-order berhasil diverifikasi! Supplier akan menyiapkan pengiriman kurir.",
        });
      }
    } catch (err) {
      const rawMessage =
        err instanceof Error
          ? err.message
          : "Pembayaran belum terverifikasi.";
      const isPending =
        rawMessage.toLowerCase().includes("not settled") ||
        rawMessage.toLowerCase().includes("belum selesai");
      setFeedback({
        type: isPending ? "status" : "error",
        message: isPending
          ? phase === "DEPOSIT"
            ? "Pembayaran DP masih menunggu penyelesaian dari bank atau e-wallet. Coba cek status kembali beberapa saat lagi."
            : "Pembayaran pelunasan masih menunggu penyelesaian dari bank atau e-wallet. Coba cek status kembali beberapa saat lagi."
          : rawMessage,
      });
      await fetchMyPreOrders();
    } finally {
      setCheckingPaymentId(null);
    }
  };

  const [isReceivingId, setIsReceivingId] = useState<string | null>(null);

  const handleConfirmReceivePreOrder = async () => {
    if (!pendingReceiveOrder) return;
    const order = pendingReceiveOrder;

    try {
      setFeedback(null);
      setIsReceivingId(order.id);
      await receivePreOrder(order.id);
      await fetchMyPreOrders();
      setFeedback({
        type: "status",
        message: "Konfirmasi penerimaan berhasil! Bunga telah diterima.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Gagal mengonfirmasi penerimaan bunga",
      });
    } finally {
      setIsReceivingId(null);
      setPendingReceiveOrder(null);
    }
  };

  const fetchData = async () => {
    await Promise.all([fetchAnnouncements(), fetchMyPreOrders()]);
  };

  const fetchAnnouncements = async () => {
    try {
      setIsLoadingAnnouncements(true);
      setError(null);
      const data = await fetchPaginatedCollection<HarvestAnnouncement>("/api/supplier/harvest-announcements?activeOnly=true", "announcements");
      setAnnouncements(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
    } finally {
      setIsLoadingAnnouncements(false);
    }
  };

  const fetchMyPreOrders = async () => {
    try {
      setIsLoadingPreOrders(true);
      setPreOrdersError(null);
      const data = await fetchPaginatedCollection<PreOrder>("/api/florist/preorders", "preOrders");
      setMyPreOrders(data);
    } catch (err) {
      setPreOrdersError(err instanceof Error ? err.message : "Gagal memuat pre-order");
    } finally {
      setIsLoadingPreOrders(false);
    }
  };

  useEffect(() => {
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openPreOrderModal = (announcement: HarvestAnnouncement) => {
    setSelectedAnnouncement(announcement);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedAnnouncement(null);
  };

  const handlePreOrderSuccess = async () => {
    await fetchData();
    closeModal();
    setActiveTab("my-orders");
  };

  const filteredAnnouncements = Array.isArray(announcements)
    ? announcements.filter(
        (ann) =>
          ann.flowerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          ann.variety?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          ann.supplier.name.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : [];

  const filteredPreOrders = Array.isArray(myPreOrders)
    ? myPreOrders.filter(
        (order) =>
          order.announcement.flowerName
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) ||
          order.announcement.supplier.name
            .toLowerCase()
            .includes(searchQuery.toLowerCase()),
      )
    : [];

  const pendingCount = Array.isArray(myPreOrders)
    ? myPreOrders.filter((o) => o.status === "PENDING").length
    : 0;

  const announcementsTotalPages = Math.max(
    1,
    Math.ceil(filteredAnnouncements.length / ANNOUNCEMENTS_PER_PAGE),
  );
  const safeAnnouncementsPage = Math.min(
    announcementsPage,
    announcementsTotalPages,
  );
  const announcementsStart = (safeAnnouncementsPage - 1) * ANNOUNCEMENTS_PER_PAGE;
  const paginatedAnnouncements = filteredAnnouncements.slice(
    announcementsStart,
    announcementsStart + ANNOUNCEMENTS_PER_PAGE,
  );

  const preOrdersTotalPages = Math.max(
    1,
    Math.ceil(filteredPreOrders.length / PREORDERS_PER_PAGE),
  );
  const safePreOrdersPage = Math.min(preOrdersPage, preOrdersTotalPages);
  const preOrdersStart = (safePreOrdersPage - 1) * PREORDERS_PER_PAGE;
  const paginatedPreOrders = filteredPreOrders.slice(
    preOrdersStart,
    preOrdersStart + PREORDERS_PER_PAGE,
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Masthead */}
      <section className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
          Rencana Panen &amp; Pre-Order
        </h1>
        <button
          type="button"
          onClick={fetchData}
          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-sm bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
        >
          Perbarui Jadwal
        </button>
      </section>

      {/* Ringkasan Status */}
      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-border bg-surface sm:grid-cols-3">
        {[
          { label: "Jadwal panen aktif", value: Array.isArray(announcements) ? announcements.length : 0 },
          { label: "Pre-order saya", value: Array.isArray(myPreOrders) ? myPreOrders.length : 0 },
          { label: "Menunggu konfirmasi", value: pendingCount, attention: pendingCount > 0 },
        ].map((item, idx) => (
          <div
            key={item.label}
            className={`min-w-0 p-4 sm:p-5 ${idx < 2 ? "border-b border-border sm:border-b-0 sm:border-r" : ""}`}
          >
            <p className="break-words text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {item.label}
            </p>
            <p
              className={`mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
                item.attention ? "text-warning" : "text-foreground"
              }`}
            >
              {item.value.toLocaleString("id-ID")}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Tampilan rencana panen"
            className="flex flex-wrap gap-2"
          >
            <button
              type="button"
              aria-pressed={activeTab === "browse"}
              onClick={() => setActiveTab("browse")}
              className={`min-h-10 rounded-sm border px-4 py-2 text-xs font-semibold transition-colors ${
                activeTab === "browse"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
              }`}
            >
              Jelajah Jadwal Panen
            </button>
            <button
              type="button"
              aria-pressed={activeTab === "my-orders"}
              onClick={() => setActiveTab("my-orders")}
              className={`min-h-10 rounded-sm border px-4 py-2 text-xs font-semibold transition-colors ${
                activeTab === "my-orders"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
              }`}
            >
              Pre-Order Saya {myPreOrders.length > 0 && `(${myPreOrders.length})`}
            </button>
          </div>

          <div className="w-full sm:w-80">
            <SearchInput
              value={searchQuery}
              onChange={(value) => {
                setSearchQuery(value);
                setAnnouncementsPage(1);
                setPreOrdersPage(1);
              }}
              placeholder="Cari nama bunga atau supplier..."
            />
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-error/30 bg-error/5 text-error"
              : "border-success/30 bg-success/10 text-success"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {activeTab === "browse" && (
        <DataStateWrapper
          isLoading={isLoadingAnnouncements && announcements.length === 0}
          error={error}
          isEmpty={filteredAnnouncements.length === 0}
          emptyTitle={
            searchQuery
              ? "Tidak ada jadwal panen yang sesuai pencarian"
              : "Belum ada pengumuman panen dari supplier"
          }
          emptyDescription={
            searchQuery
              ? "Coba ubah kata kunci pencarian"
              : "Pengumuman panen aktif dari supplier akan muncul di sini. Pre-order dapat dibuat setelah supplier mengumumkan panen."
          }
          onRetry={fetchData}
          loadingMessage="Memuat data..."
          errorTitle="Gagal Memuat Data"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {paginatedAnnouncements.map((ann) => (
                <AnnouncementCard
                  key={ann.id}
                  announcement={ann}
                  onCreatePreOrder={openPreOrderModal}
                />
              ))}
            </div>
            {filteredAnnouncements.length > ANNOUNCEMENTS_PER_PAGE && (
              <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-3.5 sm:flex-row">
                <p className="text-xs tabular-nums text-muted-foreground">
                  Menampilkan {announcementsStart + 1}–
                  {Math.min(
                    announcementsStart + ANNOUNCEMENTS_PER_PAGE,
                    filteredAnnouncements.length,
                  )}{" "}
                  dari {filteredAnnouncements.length} jadwal panen
                </p>
                <Pagination
                  currentPage={safeAnnouncementsPage}
                  totalPages={announcementsTotalPages}
                  onPageChange={(page) => {
                    setAnnouncementsPage(page);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  ariaLabel="Navigasi halaman jadwal panen"
                />
              </div>
            )}
          </div>
        </DataStateWrapper>
      )}

      {activeTab === "my-orders" && (
        <DataStateWrapper
          isLoading={isLoadingPreOrders && myPreOrders.length === 0}
          error={preOrdersError}
          isEmpty={filteredPreOrders.length === 0}
          emptyTitle={
            searchQuery
              ? "Tidak ada pre-order yang sesuai pencarian"
              : "Belum ada pre-order"
          }
          emptyDescription={
            searchQuery
              ? "Coba ubah kata kunci pencarian"
              : "Buat pre-order dari tab Jelajah Jadwal Panen"
          }
          onRetry={fetchData}
          loadingMessage="Memuat data..."
        >
          <div className="space-y-4">
            <PreOrderTable
              preOrders={paginatedPreOrders}
              onPayDeposit={handlePayDepositMidtrans}
              onPayFinal={openFinalPaymentModal}
              payingOrderId={payingOrderId}
              onCheckPaymentStatus={handleCheckPreOrderStatus}
              checkingPaymentId={checkingPaymentId}
              onReceiveOrder={(order) => setPendingReceiveOrder(order)}
              isReceivingId={isReceivingId}
              onRefresh={() => void fetchData()}
            />
            {filteredPreOrders.length > PREORDERS_PER_PAGE && (
              <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-3.5 sm:flex-row">
                <p className="text-xs tabular-nums text-muted-foreground">
                  Menampilkan {preOrdersStart + 1}–
                  {Math.min(
                    preOrdersStart + PREORDERS_PER_PAGE,
                    filteredPreOrders.length,
                  )}{" "}
                  dari {filteredPreOrders.length} pre-order
                </p>
                <Pagination
                  currentPage={safePreOrdersPage}
                  totalPages={preOrdersTotalPages}
                  onPageChange={(page) => {
                    setPreOrdersPage(page);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  ariaLabel="Navigasi halaman pre-order"
                />
              </div>
            )}
          </div>
        </DataStateWrapper>
      )}

      {isModalOpen && selectedAnnouncement && (
        <PreOrderModal
          announcement={selectedAnnouncement}
          isOpen={isModalOpen}
          onClose={closeModal}
          onSuccess={handlePreOrderSuccess}
        />
      )}

      <Modal
        isOpen={Boolean(finalPayOrder)}
        onClose={closeFinalPaymentModal}
        headerVariant="dark"
        title="Pilih Kurir & Lunasi"
        subtitle={
          finalPayOrder
            ? `${finalPayOrder.announcement.flowerName} · ${finalPayOrder.quantity} tangkai`
            : undefined
        }
        size="sm"
      >
        {finalPayOrder && (
          <div className="space-y-4">
            {finalPayError && (
              <div
                role="alert"
                className="rounded-xl border border-error/30 bg-error/5 p-3 text-xs font-medium text-error"
              >
                {finalPayError}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">
                  Pilih Kurir Pengiriman <span className="text-error">*</span>
                </p>
                {finalWeightGrams != null && (
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    Berat {(finalWeightGrams / 1000).toFixed(1)} kg
                  </span>
                )}
              </div>

              {isLoadingFinalRates ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-container-low py-6 text-xs text-muted-foreground">
                  <Loader2
                    className="h-4 w-4 animate-spin text-primary"
                    aria-hidden="true"
                  />
                  <span>Menghitung tarif kurir dari kebun...</span>
                </div>
              ) : finalRatesError ? (
                <div
                  role="alert"
                  className="space-y-2.5 rounded-xl border border-error/30 bg-error/5 p-3 text-xs text-error"
                >
                  <p className="font-medium">{finalRatesError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isLoadingFinalRates}
                      onClick={() => void fetchFinalShippingRates(finalPayOrder)}
                      className="inline-flex min-h-8 items-center justify-center rounded-sm border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50"
                    >
                      Coba Lagi
                    </button>
                    {/alamat|kode pos|toko|florist|pickup/i.test(
                      finalRatesError,
                    ) && (
                      <Link
                        href="/florist/settings/shop?returnTo=/florist/harvest-plans"
                        className="inline-flex min-h-8 items-center justify-center rounded-sm border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                      >
                        Atur Alamat Toko
                      </Link>
                    )}
                  </div>
                </div>
              ) : finalRates.length === 0 ? (
                <div
                  role="status"
                  className="space-y-2.5 rounded-xl border border-dashed border-border bg-surface-container-low p-4 text-center text-xs text-muted-foreground"
                >
                  <p>
                    Tarif kurir untuk rute pengiriman ini belum tersedia saat ini.
                  </p>
                  <button
                    type="button"
                    disabled={isLoadingFinalRates}
                    onClick={() => void fetchFinalShippingRates(finalPayOrder)}
                    className="inline-flex min-h-8 items-center justify-center rounded-sm border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container disabled:opacity-50"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                  {finalRates.map((rate) => {
                    const isSelected = selectedFinalRateId === rate.rate_id;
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
                            name="preorder_courier_rate"
                            value={rate.rate_id}
                            checked={isSelected}
                            onChange={() => {
                              setSelectedFinalRateId(rate.rate_id);
                              setFinalPayError(null);
                            }}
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
                <dt className="text-muted-foreground">Pelunasan Bunga (50%)</dt>
                <dd className="font-semibold tabular-nums text-foreground">
                  {formatRupiah(finalPayOrder.remainingAmount || 0)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Ongkos Kirim</dt>
                <dd className="font-semibold tabular-nums text-foreground">
                  {selectedFinalRate
                    ? formatRupiah(selectedFinalRate.price)
                    : "-"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-2">
                <dt className="font-semibold text-foreground">Total Bayar</dt>
                <dd className="text-base font-bold tabular-nums text-foreground">
                  {formatRupiah(
                    (finalPayOrder.remainingAmount || 0) +
                      (selectedFinalRate?.price ?? 0),
                  )}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-3 sm:flex-row sm:justify-end sm:gap-3">
              <button
                type="button"
                disabled={payingOrderId === finalPayOrder.id}
                onClick={closeFinalPaymentModal}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  isLoadingFinalRates ||
                  !selectedFinalRate ||
                  payingOrderId === finalPayOrder.id
                }
                onClick={() => void handlePayFinalMidtrans()}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
              >
                {payingOrderId === finalPayOrder.id && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>Lanjut Bayar Pelunasan</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingReceiveOrder)}
        onClose={() => setPendingReceiveOrder(null)}
        onConfirm={handleConfirmReceivePreOrder}
        title="Konfirmasi Penerimaan Bunga"
        description={
          pendingReceiveOrder
            ? `Apakah Anda yakin telah menerima bunga "${pendingReceiveOrder.announcement.flowerName}" (${pendingReceiveOrder.quantity} tangkai)?`
            : ""
        }
        confirmLabel="Konfirmasi Diterima"
        loading={Boolean(isReceivingId)}
      />
    </div>
  );
}
