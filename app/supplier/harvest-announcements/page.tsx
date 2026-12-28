"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Edit2,
  ImagePlus,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import Modal from "@/components/forms/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import {
  getSupplierHarvestAnnouncementDetail,
  createHarvestAnnouncement,
  updateHarvestAnnouncement,
  deleteHarvestAnnouncement,
  transferHarvestToStock,
  updatePreOrderStatus,
  HarvestAnnouncementItem,
  HarvestPreOrderItem,
  UpdateHarvestAnnouncementInput,
} from "@/lib/api/supplier";
import { uploadMediaFile } from "@/lib/api/florist";
import { PREORDER_DEPOSIT_DEADLINE_DAYS } from "@/lib/config/domain";
import { fetchPaginatedCollection } from "@/lib/fetchPaginatedCollection";
import {
  COMMITTED_PREORDER_STATUSES,
  getHarvestLeftoverTransferEligibility,
  isHarvestWithinDepositWindow,
} from "@/lib/supply-chain/harvest-schedule";
import { formatRupiah, formatDate } from "@/lib/utils/formatters";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import ErrorState from "@/components/ui/ErrorState";
import EmptyState from "@/components/ui/EmptyState";
import StatusBadge from "@/components/ui/StatusBadge";
import SupplierDeliveryStatus from "@/components/ui/SupplierDeliveryStatus";
import ShipmentTrackingModal from "@/components/ui/ShipmentTrackingModal";
import SearchInput from "@/components/ui/SearchInput";
import FilterBar from "@/components/ui/FilterBar";
import Pagination from "@/components/ui/Pagination";

const ITEMS_PER_PAGE = 9;

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function getMinHarvestDateString(): string {
  const target = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
  return target.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

function getAnnouncementStatus(item: HarvestAnnouncementItem): "ACTIVE" | "INACTIVE" | "PASSED" {
  if (new Date(item.harvestDate) < new Date()) return "PASSED";
  if (!item.isActive) return "INACTIVE";
  return "ACTIVE";
}

function SupplierHarvestAnnouncementsContent() {
  const searchParams = useSearchParams();
  const initialFilter =
    searchParams.get("filter") === "pending" ? "PENDING_PREORDERS" : "ALL";

  const [announcements, setAnnouncements] = useState<HarvestAnnouncementItem[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filter, Pencarian & Paginasi
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState(initialFilter);
  const [currentPage, setCurrentPage] = useState(1);

  const minHarvestDate = useMemo(() => getMinHarvestDateString(), []);

  // Modal Tambah Pengumuman Panen
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);
  const [isUploadingAddImage, setIsUploadingAddImage] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addForm, setAddForm] = useState<{
    flowerName: string;
    variety: string;
    estimatedQuantity: string;
    pricePerUnit: string;
    harvestDate: string;
    description: string;
    location: string;
    image: string | null;
  }>({
    flowerName: "",
    variety: "",
    estimatedQuantity: "200",
    pricePerUnit: "12000",
    harvestDate: "",
    description: "",
    location: "Kebun Mitra",
    image: null,
  });

  // Modal Edit Pengumuman Panen
  const [editingItem, setEditingItem] =
    useState<HarvestAnnouncementItem | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [isUploadingEditImage, setIsUploadingEditImage] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    flowerName: string;
    variety: string;
    estimatedQuantity: string;
    pricePerUnit: string;
    harvestDate: string;
    location: string;
    description: string;
    image: string | null;
    isActive: boolean;
  }>({
    flowerName: "",
    variety: "",
    estimatedQuantity: "100",
    pricePerUnit: "10000",
    harvestDate: "",
    location: "",
    description: "",
    image: null,
    isActive: true,
  });

  // Modal Transfer Sisa Panen ke Stok Biasa (QC Supplier)
  const [transferringItem, setTransferringItem] =
    useState<HarvestAnnouncementItem | null>(null);
  const [transferMaxQty, setTransferMaxQty] = useState(0);
  const [transferQty, setTransferQty] = useState("");
  const [transferPrice, setTransferPrice] = useState("");
  const [transferNotes, setTransferNotes] = useState("");
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const trimmedTransferQty = transferQty.trim();
  const parsedTransferQty = /^\d+$/.test(trimmedTransferQty)
    ? Number(trimmedTransferQty)
    : null;
  const trimmedTransferPrice = transferPrice.trim();
  const parsedTransferPrice = /^\d+$/.test(trimmedTransferPrice)
    ? Number(trimmedTransferPrice)
    : null;

  // Modal Detail & Daftar Pre-Order Florist
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] =
    useState<HarvestAnnouncementItem | null>(null);
  const [trackingPreOrder, setTrackingPreOrder] =
    useState<HarvestPreOrderItem | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailSuccess, setDetailSuccess] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [pendingCancelPreOrderId, setPendingCancelPreOrderId] = useState<
    string | null
  >(null);
  const [cancelReasonDraft, setCancelReasonDraft] = useState("");
  const [cancelDialogError, setCancelDialogError] = useState<string | null>(
    null,
  );
  const [pendingDeleteAnnouncement, setPendingDeleteAnnouncement] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Ambil seluruh daftar pengumuman panen
  const fetchAnnouncements = async (silent = false) => {
    try {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      const list = await fetchPaginatedCollection<HarvestAnnouncementItem>(
        "/api/supplier/harvest-announcements",
        "announcements",
      );
      setAnnouncements(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memuat jadwal pengumuman panen",
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => fetchAnnouncements());
  }, []);

  // Ringkasan KPI
  const summaryStats = useMemo(() => {
    const total = announcements.length;
    const readyToOrder = announcements.filter(
      (item) => getAnnouncementStatus(item) === "ACTIVE",
    ).length;
    const totalPreOrders = announcements.reduce(
      (sum, item) => sum + (item._count?.preOrders ?? 0),
      0,
    );
    const totalReserved = announcements.reduce(
      (sum, item) => sum + (item.totalReservedQuantity ?? 0),
      0,
    );
    return { total, readyToOrder, totalPreOrders, totalReserved };
  }, [announcements]);

  const filteredAnnouncements = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    return announcements.filter((item) => {
      const status = getAnnouncementStatus(item);
      if (activeFilter === "PENDING_PREORDERS") {
        if ((item.pendingPreOrderCount ?? 0) <= 0) return false;
      } else if (activeFilter !== "ALL" && status !== activeFilter) {
        return false;
      }
      if (!keyword) return true;
      return (
        item.flowerName.toLowerCase().includes(keyword) ||
        (item.variety?.toLowerCase().includes(keyword) ?? false) ||
        (item.location?.toLowerCase().includes(keyword) ?? false)
      );
    });
  }, [announcements, searchQuery, activeFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredAnnouncements.length / ITEMS_PER_PAGE),
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAnnouncements = useMemo(() => {
    const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredAnnouncements.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredAnnouncements, safePage]);

  const filterOptions = [
    { id: "ALL", label: "Semua", count: announcements.length },
    {
      id: "PENDING_PREORDERS",
      label: "Perlu Konfirmasi",
      count: announcements.filter(
        (item) => (item.pendingPreOrderCount ?? 0) > 0,
      ).length,
    },
    {
      id: "ACTIVE",
      label: "Siap Dipesan",
      count: announcements.filter(
        (item) => getAnnouncementStatus(item) === "ACTIVE",
      ).length,
    },
    {
      id: "INACTIVE",
      label: "Nonaktif",
      count: announcements.filter(
        (item) => getAnnouncementStatus(item) === "INACTIVE",
      ).length,
    },
    {
      id: "PASSED",
      label: "Panen Selesai",
      count: announcements.filter(
        (item) => getAnnouncementStatus(item) === "PASSED",
      ).length,
    },
  ];

  // Handler simpan pengumuman panen baru
  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmittingAdd(true);
      setAddError(null);
      setActionError(null);
      const trimmedName = addForm.flowerName.trim();
      const trimmedDesc = addForm.description?.trim() || "";
      if (!trimmedName) throw new Error("Nama bunga wajib diisi");
      if (!addForm.harvestDate)
        throw new Error("Tanggal panen wajib ditentukan");
      if (addForm.harvestDate < minHarvestDate) {
        throw new Error(
          "Tanggal panen minimal 4 hari dari sekarang agar florist sempat melunasi DP.",
        );
      }
      const parsedQty = parseNonNegativeInt(addForm.estimatedQuantity);
      const parsedPrice = parseNonNegativeInt(addForm.pricePerUnit);
      if (parsedQty === null || parsedQty <= 0)
        throw new Error("Estimasi hasil panen minimal 1 tangkai");
      if (parsedPrice === null)
        throw new Error("Harga per satuan wajib berupa angka bulat minimal 0");
      if (trimmedDesc && trimmedDesc.length < 10) {
        throw new Error("Deskripsi minimal 10 karakter jika diisi");
      }

      await createHarvestAnnouncement({
        flowerName: trimmedName,
        variety: addForm.variety.trim() || undefined,
        estimatedQuantity: parsedQty,
        pricePerUnit: parsedPrice,
        harvestDate: new Date(`${addForm.harvestDate}T00:00:00.000Z`).toISOString(),
        description: trimmedDesc || undefined,
        location: addForm.location.trim() || "Kebun Mitra",
        image: addForm.image || undefined,
      });

      setIsAddModalOpen(false);
      setAddForm({
        flowerName: "",
        variety: "",
        estimatedQuantity: "200",
        pricePerUnit: "12000",
        harvestDate: "",
        description: "",
        location: "Kebun Mitra",
        image: null,
      });
      setActionSuccess(
        `Jadwal panen "${trimmedName}" berhasil dipublikasikan.`,
      );
      await fetchAnnouncements(true);
      setCurrentPage(1);
    } catch (err) {
      setAddError(
        err instanceof Error ? err.message : "Gagal membuat pengumuman panen",
      );
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  // Handler upload gambar pengumuman panen ke R2
  const handleHarvestImageUpload = async (
    file: File | undefined,
    mode: "add" | "edit",
  ) => {
    if (!file) return;
    const setUploading =
      mode === "add" ? setIsUploadingAddImage : setIsUploadingEditImage;
    const setErr = mode === "add" ? setAddError : setEditError;
    try {
      setErr(null);
      setUploading(true);
      const uploaded = await uploadMediaFile(file);
      if (mode === "add") {
        setAddForm((prev) => ({ ...prev, image: uploaded.url }));
      } else {
        setEditForm((prev) => ({ ...prev, image: uploaded.url }));
      }
    } catch (err) {
      setErr(
        err instanceof Error ? err.message : "Gagal mengunggah foto panen",
      );
    } finally {
      setUploading(false);
    }
  };

  // Buka modal edit jadwal panen
  const handleOpenEdit = (item: HarvestAnnouncementItem) => {
    setEditError(null);
    setEditingItem(item);
    setEditForm({
      flowerName: item.flowerName,
      variety: item.variety || "",
      estimatedQuantity: String(item.estimatedQuantity),
      pricePerUnit: String(item.pricePerUnit),
      harvestDate: item.harvestDate.slice(0, 10),
      location: item.location || "",
      description: item.description || "",
      image: item.image ?? null,
      isActive: item.isActive,
    });
  };

  // Simpan pembaruan jadwal panen
  const handleUpdateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const hasAnyPreOrders = (editingItem._count?.preOrders ?? 0) > 0;
    const hasCommittedPreOrders = (editingItem.committedPreOrderCount ?? 0) > 0;
    const hasPendingPreOrders = (editingItem.pendingPreOrderCount ?? 0) > 0;
    const minReserved = editingItem.totalReservedQuantity ?? 0;
    const originalDateStr = editingItem.harvestDate.slice(0, 10);

    try {
      setIsSubmittingEdit(true);
      setEditError(null);
      setActionError(null);

      const trimmedName = editForm.flowerName.trim();
      const trimmedDesc = editForm.description.trim();
      const parsedQty = parseNonNegativeInt(editForm.estimatedQuantity);
      const parsedPrice = parseNonNegativeInt(editForm.pricePerUnit);
      if (!trimmedName) throw new Error("Nama bunga wajib diisi");
      if (parsedQty === null || parsedQty < 1) {
        throw new Error("Estimasi hasil panen minimal 1 tangkai");
      }
      if (parsedQty < minReserved) {
        throw new Error(
          `Estimasi hasil panen tidak boleh kurang dari ${minReserved} tangkai yang sudah dipesan.`,
        );
      }
      if (!hasAnyPreOrders && parsedPrice === null) {
        throw new Error("Harga per satuan wajib berupa angka bulat minimal 0");
      }
      if (!hasCommittedPreOrders && !editForm.harvestDate) {
        throw new Error("Tanggal panen wajib ditentukan");
      }
      if (trimmedDesc && trimmedDesc.length < 10) {
        throw new Error("Deskripsi minimal 10 karakter jika diisi");
      }

      const payload: UpdateHarvestAnnouncementInput = {
        flowerName: trimmedName,
        variety: editForm.variety.trim(),
        estimatedQuantity: parsedQty,
        location: editForm.location.trim(),
        image: editForm.image ?? null,
        isActive: editForm.isActive,
      };
      if (trimmedDesc) {
        payload.description = trimmedDesc;
      }
      if (!hasAnyPreOrders && parsedPrice !== null) {
        payload.pricePerUnit = parsedPrice;
      }
      if (!hasCommittedPreOrders && editForm.harvestDate !== originalDateStr) {
        if (editForm.harvestDate < minHarvestDate) {
          throw new Error(
            "Tanggal panen baru minimal 4 hari dari sekarang agar florist sempat melunasi DP.",
          );
        }
        if (hasPendingPreOrders && editForm.harvestDate < originalDateStr) {
          throw new Error(
            "Tanggal panen hanya dapat dimundurkan saat masih ada pre-order menunggu.",
          );
        }
        payload.harvestDate = new Date(
          `${editForm.harvestDate}T00:00:00.000Z`,
        ).toISOString();
      }

      await updateHarvestAnnouncement(editingItem.id, payload);
      setEditingItem(null);
      setActionSuccess(
        `Jadwal panen "${trimmedName}" berhasil diperbarui.`,
      );
      await fetchAnnouncements(true);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : "Gagal memperbarui jadwal panen",
      );
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // Buka modal QC untuk memindahkan sisa panen ke katalog stok biasa
  const handleOpenTransfer = (
    item: HarvestAnnouncementItem,
    remainingQty: number,
  ) => {
    setTransferError(null);
    setTransferringItem(item);
    setTransferMaxQty(remainingQty);
    setTransferQty(String(remainingQty));
    setTransferPrice(String(item.pricePerUnit));
    setTransferNotes("");
  };

  // Simpan pemindahan sisa panen layak jual ke katalog stok biasa supplier
  const handleTransferToStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferringItem) return;

    try {
      setIsTransferring(true);
      setTransferError(null);
      setActionError(null);

      if (
        !trimmedTransferQty ||
        parsedTransferQty === null ||
        !Number.isInteger(parsedTransferQty) ||
        parsedTransferQty < 1
      ) {
        throw new Error("Jumlah layak jual minimal 1 tangkai");
      }
      if (parsedTransferQty > transferMaxQty) {
        throw new Error(
          `Jumlah tidak boleh melebihi sisa panen (${transferMaxQty.toLocaleString("id-ID")} tangkai)`,
        );
      }
      if (
        !trimmedTransferPrice ||
        parsedTransferPrice === null ||
        !Number.isInteger(parsedTransferPrice) ||
        parsedTransferPrice < 0
      ) {
        throw new Error("Harga jual wajib diisi dan tidak boleh negatif");
      }

      const trimmedNotes = transferNotes.trim();
      const result = await transferHarvestToStock(transferringItem.id, {
        quantity: parsedTransferQty,
        pricePerUnit: parsedTransferPrice,
        qcNotes: trimmedNotes || undefined,
      });

      setTransferringItem(null);
      setActionSuccess(
        result.message ||
          `${result.transferredQuantity} tangkai sisa panen berhasil dimasukkan ke stok biasa.`,
      );
      await fetchAnnouncements(true);
    } catch (err) {
      setTransferError(
        err instanceof Error
          ? err.message
          : "Gagal memindahkan sisa panen ke stok biasa",
      );
    } finally {
      setIsTransferring(false);
    }
  };

  // Handler buka rincian dan pre-order florist
  const handleOpenDetail = async (id: string) => {
    setActionError(null);
    setDetailError(null);
    setDetailSuccess(null);
    try {
      setIsDetailModalOpen(true);
      setIsLoadingDetail(true);
      const detail = await getSupplierHarvestAnnouncementDetail(id);
      setSelectedAnnouncement(detail);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Gagal memuat detail pre-order panen",
      );
      setIsDetailModalOpen(false);
    } finally {
      setIsLoadingDetail(false);
    }
  };

  // Handler tutup modal detail pre-order
  const handleCloseDetailModal = () => {
    setIsDetailModalOpen(false);
    setDetailError(null);
    setDetailSuccess(null);
  };

  // Handler ubah status pre-order florist (Konfirmasi / Batalkan)
  const submitPreOrderUpdate = async (
    preOrderId: string,
    status: "CONFIRMED" | "CANCELLED",
    cancelReason?: string,
  ) => {
    setDetailError(null);
    setDetailSuccess(null);
    setCancelDialogError(null);
    if (status === "CANCELLED" && cancelReason !== undefined) {
      setCancelReasonDraft(cancelReason);
    }
    try {
      setActionLoadingId(preOrderId);
      await updatePreOrderStatus(preOrderId, status, cancelReason);
      if (status === "CANCELLED") {
        setPendingCancelPreOrderId(null);
        setCancelReasonDraft("");
        setCancelDialogError(null);
      }
      if (selectedAnnouncement) {
        const updatedDetail = await getSupplierHarvestAnnouncementDetail(
          selectedAnnouncement.id,
        );
        setSelectedAnnouncement(updatedDetail);
      }
      const feedbackMsg =
        status === "CONFIRMED"
          ? "Pre-order berhasil dikonfirmasi. Florist kini dapat membayar DP."
          : "Pre-order berhasil ditolak dan notifikasi telah dikirim ke florist.";
      setDetailSuccess(feedbackMsg);
      setActionSuccess(feedbackMsg);
      await fetchAnnouncements(true);
    } catch (err) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : "Gagal memperbarui status pre-order";
      setDetailError(errorMsg);
      if (status === "CANCELLED") {
        setCancelDialogError(errorMsg);
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUpdatePreOrder = (
    preOrderId: string,
    status: "CONFIRMED" | "CANCELLED",
  ) => {
    if (status === "CANCELLED") {
      setCancelDialogError(null);
      setCancelReasonDraft("");
      setPendingCancelPreOrderId(preOrderId);
      return;
    }
    void submitPreOrderUpdate(preOrderId, status);
  };

  // Handler hapus pengumuman panen
  const handleConfirmDeleteAnnouncement = async () => {
    if (!pendingDeleteAnnouncement) return;
    const { id, name } = pendingDeleteAnnouncement;
    setActionError(null);
    setActionSuccess(null);
    try {
      setDeletingId(id);
      await deleteHarvestAnnouncement(id);
      setActionSuccess(`Jadwal panen "${name}" berhasil dihapus.`);
      await fetchAnnouncements(true);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal menghapus rencana panen",
      );
    } finally {
      setDeletingId(null);
      setPendingDeleteAnnouncement(null);
    }
  };

  if (isLoading) {
    return <LoadingSpinner message="Memuat jadwal & rencana panen kebun..." />;
  }
  if (error) {
    return (
      <ErrorState
        title="Jadwal Panen Gagal Dimuat"
        error={error}
        onRetry={() => void fetchAnnouncements()}
      />
    );
  }

  const editingHasPreOrders = (editingItem?._count?.preOrders ?? 0) > 0;
  const editingHasCommittedPreOrders =
    (editingItem?.committedPreOrderCount ?? 0) > 0;
  const editingHasPendingPreOrders =
    (editingItem?.pendingPreOrderCount ?? 0) > 0;
  const editingMinReserved = editingItem?.totalReservedQuantity ?? 0;
  const editingMinHarvestDate =
    editingItem &&
    editingHasPendingPreOrders &&
    editingItem.harvestDate.slice(0, 10) > minHarvestDate
      ? editingItem.harvestDate.slice(0, 10)
      : minHarvestDate;

  const selectedPreOrders = selectedAnnouncement?.preOrders ?? [];
  const selectedHasPendingPreOrders = selectedPreOrders.some(
    (order) => order.status === "PENDING",
  );
  const selectedHasCommittedPreOrders = selectedPreOrders.some((order) =>
    (COMMITTED_PREORDER_STATUSES as readonly string[]).includes(order.status),
  );
  const selectedWithinDepositWindow = selectedAnnouncement
    ? isHarvestWithinDepositWindow(
        selectedAnnouncement.harvestDate,
        PREORDER_DEPOSIT_DEADLINE_DAYS,
      )
    : false;
  const isTransferringPreHarvest = transferringItem
    ? new Date(transferringItem.harvestDate) > new Date()
    : false;

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Header Editorial Gelap */}
      <div className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Jadwal Panen
          </h1>
          <p className="mt-1.5 text-sm text-white/65 tabular-nums">
            {summaryStats.readyToOrder} siap dipesan · {summaryStats.totalPreOrders} pre-order
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void fetchAnnouncements(true)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 sm:px-5"
          >
            {isRefreshing && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddError(null);
              setIsAddModalOpen(true);
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-sm bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:px-5"
          >
            Buat Jadwal
          </button>
        </div>
      </div>

      {/* Ringkasan KPI 4-sel */}
      <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-4">
        <div className="min-w-0 border-b border-r border-border p-4 sm:p-5 lg:border-b-0">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Total Jadwal
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
            {summaryStats.total}
          </p>
        </div>
        <div className="min-w-0 border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Siap Dipesan
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-primary sm:text-3xl">
            {summaryStats.readyToOrder}
          </p>
        </div>
        <div className="min-w-0 border-r border-border p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Total Pre-Order
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
            {summaryStats.totalPreOrders}
          </p>
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Kuota Terpesan
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-success sm:text-3xl">
            {summaryStats.totalReserved.toLocaleString("id-ID")}
          </p>
        </div>
      </div>

      {/* Banner Umpan Balik */}
      {actionSuccess && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success"
        >
          <span className="min-w-0 break-words">{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="shrink-0 text-xs font-semibold underline"
          >
            Tutup
          </button>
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

      {/* Bar Pencarian & Filter */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SearchInput
          value={searchQuery}
          onChange={(value) => {
            setSearchQuery(value);
            setCurrentPage(1);
          }}
          placeholder="Cari bunga, varietas, atau lokasi kebun..."
          className="w-full lg:max-w-md"
        />
        <FilterBar
          filters={filterOptions}
          activeFilter={activeFilter}
          onChange={(filterId) => {
            setActiveFilter(filterId);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* Grid Kartu Pengumuman Panen */}
      {filteredAnnouncements.length === 0 ? (
        <EmptyState
          title={
            searchQuery || activeFilter !== "ALL"
              ? "Tidak ada jadwal panen yang cocok"
              : "Belum ada jadwal panen"
          }
          description={
            searchQuery || activeFilter !== "ALL"
              ? "Ubah kata kunci atau filter status."
              : "Tambahkan jadwal panen agar florist dapat memesan lebih awal."
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedAnnouncements.map((item) => {
              const reserved = item.totalReservedQuantity || 0;
              const remaining = Math.max(0, item.estimatedQuantity - reserved);
              const status = getAnnouncementStatus(item);
              const hasPreOrders = (item._count?.preOrders ?? 0) > 0;
              const pendingPreOrderCount = item.pendingPreOrderCount ?? 0;
              const readyToShipPreOrderCount =
                item.readyToShipPreOrderCount ?? 0;
              const eligibility = getHarvestLeftoverTransferEligibility({
                estimatedQuantity: item.estimatedQuantity,
                totalReservedQuantity: reserved,
                transferredAt: item.transferredAt,
                pendingPreOrderCount,
              });

              return (
                <article
                  key={item.id}
                  className="m-card flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface"
                >
                  <div className="min-w-0">
                    <div className="relative h-40 w-full overflow-hidden bg-surface-container-low">
                      {item.image ? (
                        <Image
                          src={item.image}
                          alt={item.flowerName}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center font-display text-4xl italic text-primary/40">
                          {item.flowerName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="absolute left-3 top-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold backdrop-blur-xs ${
                            item.transferredAt
                              ? "border-success/30 bg-surface/90 text-success"
                              : status === "ACTIVE"
                                ? "border-primary/25 bg-surface/90 text-primary"
                                : status === "INACTIVE"
                                  ? "border-border bg-surface/90 text-muted-foreground"
                                  : "border-warning/30 bg-surface/90 text-warning"
                          }`}
                        >
                          {item.transferredAt
                            ? "Sisa Masuk ke Stok"
                            : status === "PASSED"
                              ? "Panen Selesai"
                              : status === "INACTIVE"
                                ? "Nonaktif"
                                : "Siap Dipesan"}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 pb-0 sm:p-5 sm:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold tracking-normal text-foreground">
                            {item.flowerName}
                          </h3>
                          <p className="truncate text-xs text-muted-foreground">
                            {item.variety || "Standar"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground"
                            title="Ubah Jadwal Panen"
                            aria-label={`Ubah jadwal ${item.flowerName}`}
                          >
                            <Edit2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === item.id || hasPreOrders}
                            onClick={() =>
                              setPendingDeleteAnnouncement({
                                id: item.id,
                                name: item.flowerName,
                              })
                            }
                            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-error/10 hover:text-error disabled:cursor-not-allowed disabled:opacity-40"
                            title={
                              hasPreOrders
                                ? "Jadwal dengan pre-order tidak dapat dihapus; nonaktifkan melalui Edit."
                                : "Hapus Pengumuman"
                            }
                            aria-label={`Hapus pengumuman ${item.flowerName}`}
                          >
                            {deletingId === item.id ? (
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Badge Aksi Pre-Order Menunggu & Perlu Resi */}
                      {(pendingPreOrderCount > 0 ||
                        readyToShipPreOrderCount > 0) && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {pendingPreOrderCount > 0 && (
                            <span className="inline-flex items-center rounded-full border border-warning/30 bg-warning/10 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-warning">
                              {pendingPreOrderCount} Perlu Konfirmasi
                            </span>
                          )}
                          {readyToShipPreOrderCount > 0 && (
                            <span className="inline-flex items-center rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-info">
                              {readyToShipPreOrderCount} Perlu Resi
                            </span>
                          )}
                        </div>
                      )}

                      {/* Informasi Tanggal & Lokasi */}
                      <div className="mt-3.5 space-y-1.5 border-y border-border py-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-muted-foreground">Panen</span>
                          <strong className="text-right text-foreground">
                            <time
                              dateTime={item.harvestDate}
                              className="tabular-nums"
                            >
                              {formatDate(item.harvestDate)}
                            </time>
                          </strong>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-muted-foreground">Lokasi</span>
                          <span className="min-w-0 truncate text-right text-foreground">
                            {item.location || "Kebun Utama"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-muted-foreground">Harga</span>
                          <span className="text-right font-semibold tabular-nums text-foreground">
                            {formatRupiah(item.pricePerUnit)}/tangkai
                          </span>
                        </div>
                      </div>

                      {/* Metrik Kuota Panen */}
                      <div className="mt-3.5 grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-surface-container-lowest text-center text-xs">
                        <div className="min-w-0 px-1.5 py-2.5 sm:px-2">
                          <p className="text-[10px] text-muted-foreground sm:text-[11px]">
                            Estimasi
                          </p>
                          <p className="mt-0.5 break-words font-bold tabular-nums text-foreground">
                            {item.estimatedQuantity.toLocaleString("id-ID")}
                          </p>
                        </div>
                        <div className="min-w-0 px-1.5 py-2.5 sm:px-2">
                          <p className="text-[10px] text-muted-foreground sm:text-[11px]">
                            Terpesan
                          </p>
                          <p className="mt-0.5 break-words font-bold tabular-nums text-foreground">
                            {reserved.toLocaleString("id-ID")}
                          </p>
                        </div>
                        <div className="min-w-0 px-1.5 py-2.5 sm:px-2">
                          <p className="text-[10px] text-muted-foreground sm:text-[11px]">
                            Sisa
                          </p>
                          <p className="mt-0.5 break-words font-bold tabular-nums text-foreground">
                            {remaining.toLocaleString("id-ID")}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Aksi Pre-Order & Transfer Sisa Panen */}
                  <div className="mt-4 space-y-2 border-t border-border p-4 pt-3.5 sm:mt-5 sm:p-5 sm:pt-4">
                    {item.transferredAt ? (
                      <Link
                        href="/supplier/stocks"
                        className="flex min-h-10 w-full items-center justify-center rounded-sm border border-success/25 bg-success/10 px-3 py-2 text-center text-xs font-semibold tabular-nums text-success transition-colors hover:bg-success/15"
                      >
                        Lihat di Stok (
                        {(item.transferredToStockQty ?? 0).toLocaleString("id-ID")}{" "}
                        tangkai)
                      </Link>
                    ) : (
                      eligibility.remainingQuantity > 0 && (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            disabled={!eligibility.canTransfer}
                            title={
                              eligibility.blockedByPendingPreOrders
                                ? "Konfirmasi atau tolak semua pre-order yang masih menunggu sebelum memindahkan sisa panen ke stok."
                                : undefined
                            }
                            onClick={() =>
                              handleOpenTransfer(
                                item,
                                eligibility.remainingQuantity,
                              )
                            }
                            className="flex min-h-10 w-full items-center justify-center rounded-sm border border-primary/30 bg-primary/10 px-3 py-2 text-center text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Masukkan Sisa ke Stok
                          </button>
                          {eligibility.blockedByPendingPreOrders && (
                            <p className="text-[11px] leading-snug text-warning">
                              Proses {pendingPreOrderCount} pre-order menunggu
                              sebelum memindahkan sisa ke stok.
                            </p>
                          )}
                        </div>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenDetail(item.id)}
                      className="flex min-h-10 w-full items-center justify-center rounded-sm bg-surface-container px-3 py-2 text-center text-xs font-semibold tabular-nums text-foreground transition-colors hover:bg-surface-container-high"
                    >
                      Pemesan ({item._count?.preOrders || 0})
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            ariaLabel="Navigasi halaman jadwal panen"
          />
        </div>
      )}

      {/* Modal Buat Pengumuman Panen Baru */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmittingAdd && setIsAddModalOpen(false)}
        headerVariant="dark"
        title="Buat Jadwal Panen"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={isSubmittingAdd}
              onClick={() => setIsAddModalOpen(false)}
              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:flex-initial"
            >
              Batal
            </button>
            <button
              type="submit"
              form="add-harvest-form"
              disabled={isSubmittingAdd || isUploadingAddImage}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:flex-initial"
            >
              {isSubmittingAdd && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>Publikasikan</span>
            </button>
          </>
        }
      >
        {addError && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
          >
            {addError}
          </div>
        )}
        <form id="add-harvest-form" onSubmit={handleCreateAnnouncement} className="space-y-4">
          <div>
            <label
              htmlFor="add-harvest-name"
              className="block text-sm font-medium text-foreground"
            >
              Nama Bunga <span className="text-error" aria-hidden="true">*</span>
            </label>
            <input
              id="add-harvest-name"
              type="text"
              required
              placeholder="Contoh: Krisan Spray / Mawar Holland"
              value={addForm.flowerName}
              onChange={(e) =>
                setAddForm((prev) => ({
                  ...prev,
                  flowerName: e.target.value,
                }))
              }
              className="input-field mt-1.5 w-full"
            />
          </div>
          <div>
            <label
              htmlFor="add-harvest-variety"
              className="block text-sm font-medium text-foreground"
            >
              Varietas / Warna
            </label>
            <input
              id="add-harvest-variety"
              type="text"
              placeholder="Contoh: Putih Salju / Kuning Emas"
              value={addForm.variety || ""}
              onChange={(e) =>
                setAddForm((prev) => ({ ...prev, variety: e.target.value }))
              }
              className="input-field mt-1.5 w-full"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-harvest-qty"
                className="block text-sm font-medium text-foreground"
              >
                Estimasi Panen (tangkai){" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="add-harvest-qty"
                type="number"
                inputMode="numeric"
                min="1"
                required
                value={addForm.estimatedQuantity}
                onChange={(e) =>
                  setAddForm((prev) => ({
                    ...prev,
                    estimatedQuantity: e.target.value,
                  }))
                }
                className="input-field mt-1.5 w-full tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="add-harvest-price"
                className="block text-sm font-medium text-foreground"
              >
                Harga per Tangkai (Rp){" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="add-harvest-price"
                type="number"
                inputMode="numeric"
                min="0"
                step="500"
                required
                value={addForm.pricePerUnit}
                onChange={(e) =>
                  setAddForm((prev) => ({
                    ...prev,
                    pricePerUnit: e.target.value,
                  }))
                }
                className="input-field mt-1.5 w-full tabular-nums"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="add-harvest-date"
              className="block text-sm font-medium text-foreground"
            >
              Tanggal Panen{" "}
              <span className="text-error" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="add-harvest-date"
              type="date"
              required
              min={minHarvestDate}
              value={addForm.harvestDate}
              onChange={(e) =>
                setAddForm((prev) => ({
                  ...prev,
                  harvestDate: e.target.value,
                }))
              }
              className="input-field mt-1.5 w-full tabular-nums"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Minimal 4 hari dari hari ini.
            </p>
          </div>
          <div>
            <label
              htmlFor="add-harvest-location"
              className="block text-sm font-medium text-foreground"
            >
              Lokasi Kebun
            </label>
            <input
              id="add-harvest-location"
              type="text"
              placeholder="Contoh: Batu, Malang / Pasuruan, Jawa Timur"
              value={addForm.location || ""}
              onChange={(e) =>
                setAddForm((prev) => ({
                  ...prev,
                  location: e.target.value,
                }))
              }
              className="input-field mt-1.5 w-full"
            />
          </div>
          <div>
            <label
              htmlFor="add-harvest-desc"
              className="block text-sm font-medium text-foreground"
            >
              Catatan / Deskripsi Panen{" "}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </label>
            <textarea
              id="add-harvest-desc"
              rows={2}
              placeholder="Contoh: Kualitas grade A batang panjang 60cm (minimal 10 karakter bila diisi)"
              value={addForm.description || ""}
              onChange={(e) =>
                setAddForm((prev) => ({
                  ...prev,
                  description: e.target.value,
                }))
              }
              className="input-field mt-1.5 w-full"
            />
          </div>
          <div>
            <span className="block text-sm font-medium text-foreground">
              Foto Bunga Panen{" "}
              <span className="font-normal text-muted-foreground">(opsional)</span>
            </span>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 sm:gap-4">
              {addForm.image ? (
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-container-low">
                  <Image
                    src={addForm.image}
                    alt="Pratinjau foto jadwal panen"
                    fill
                    unoptimized
                    className="object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setAddForm((prev) => ({ ...prev, image: null }))}
                    aria-label="Hapus foto jadwal panen"
                    className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-dark/80 text-white hover:bg-surface-dark"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
              <label
                htmlFor="add-harvest-image-input"
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-surface-container-lowest px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-surface-container-low"
              >
                {isUploadingAddImage ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                    <span>Mengunggah...</span>
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>{addForm.image ? "Ganti Foto Panen" : "Upload Foto Panen"}</span>
                  </>
                )}
              </label>
              <input
                id="add-harvest-image-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={isUploadingAddImage}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void handleHarvestImageUpload(f, "add");
                }}
                className="sr-only"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Jadwal Panen */}
      <Modal
        isOpen={Boolean(editingItem)}
        onClose={() => !isSubmittingEdit && setEditingItem(null)}
        headerVariant="dark"
        title="Ubah Jadwal Panen"
        subtitle={editingItem ? editingItem.flowerName : undefined}
        size="md"
        footer={
          editingItem ? (
            <>
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={() => setEditingItem(null)}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:flex-initial"
              >
                Batal
              </button>
              <button
                type="submit"
                form="edit-harvest-form"
                disabled={isSubmittingEdit || isUploadingEditImage}
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:flex-initial"
              >
                {isSubmittingEdit && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>Simpan Perubahan</span>
              </button>
            </>
          ) : undefined
        }
      >
        {editingItem && (
          <div className="space-y-4">
            {editError && (
              <div
                role="alert"
                className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
              >
                {editError}
              </div>
            )}
            {editingHasCommittedPreOrders ? (
              <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                Harga dan tanggal panen terkunci karena sudah ada pre-order yang
                dikonfirmasi atau dibayar.
              </p>
            ) : editingHasPreOrders ? (
              <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                Harga terkunci karena sudah ada pre-order. Tanggal panen masih
                dapat dimundurkan karena belum ada pre-order yang dikonfirmasi.
              </p>
            ) : null}
            <form id="edit-harvest-form" onSubmit={handleUpdateAnnouncement} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-harvest-name"
                  className="block text-sm font-medium text-foreground"
                >
                  Nama Bunga <span className="text-error" aria-hidden="true">*</span>
                </label>
                <input
                  id="edit-harvest-name"
                  type="text"
                  required
                  value={editForm.flowerName}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      flowerName: e.target.value,
                    }))
                  }
                  className="input-field mt-1.5 w-full"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-harvest-variety"
                  className="block text-sm font-medium text-foreground"
                >
                  Varietas / Warna
                </label>
                <input
                  id="edit-harvest-variety"
                  type="text"
                  value={editForm.variety}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      variety: e.target.value,
                    }))
                  }
                  className="input-field mt-1.5 w-full"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-harvest-qty"
                    className="block text-sm font-medium text-foreground"
                  >
                    Estimasi Panen (tangkai){" "}
                    <span className="text-error" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    id="edit-harvest-qty"
                    type="number"
                    inputMode="numeric"
                    min={Math.max(1, editingMinReserved)}
                    required
                    value={editForm.estimatedQuantity}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        estimatedQuantity: e.target.value,
                      }))
                    }
                    className="input-field mt-1.5 w-full tabular-nums"
                  />
                  {editingMinReserved > 0 && (
                    <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                      Minimal {editingMinReserved.toLocaleString("id-ID")} tangkai (sudah dipesan).
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="edit-harvest-price"
                    className="block text-sm font-medium text-foreground"
                  >
                    Harga per Tangkai (Rp)
                  </label>
                  <input
                    id="edit-harvest-price"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="500"
                    disabled={editingHasPreOrders}
                    value={editForm.pricePerUnit}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        pricePerUnit: e.target.value,
                      }))
                    }
                    className="input-field mt-1.5 w-full tabular-nums disabled:opacity-60"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="edit-harvest-date"
                  className="block text-sm font-medium text-foreground"
                >
                  Tanggal Panen
                </label>
                <input
                  id="edit-harvest-date"
                  type="date"
                  min={
                    editingHasCommittedPreOrders
                      ? undefined
                      : editingMinHarvestDate
                  }
                  disabled={editingHasCommittedPreOrders}
                  value={editForm.harvestDate}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      harvestDate: e.target.value,
                    }))
                  }
                  className="input-field mt-1.5 w-full tabular-nums disabled:opacity-60"
                />
                {!editingHasCommittedPreOrders && editingHasPendingPreOrders && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Tanggal panen hanya dapat dimundurkan (minimal 4 hari dari
                    hari ini) saat ada pre-order menunggu.
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="edit-harvest-location"
                  className="block text-sm font-medium text-foreground"
                >
                  Lokasi Kebun
                </label>
                <input
                  id="edit-harvest-location"
                  type="text"
                  value={editForm.location}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      location: e.target.value,
                    }))
                  }
                  className="input-field mt-1.5 w-full"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-harvest-desc"
                  className="block text-sm font-medium text-foreground"
                >
                  Catatan / Deskripsi Panen{" "}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </label>
                <textarea
                  id="edit-harvest-desc"
                  rows={2}
                  placeholder="Minimal 10 karakter jika diisi"
                  value={editForm.description}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="input-field mt-1.5 w-full"
                />
              </div>
              <div>
                <span className="block text-sm font-medium text-foreground">
                  Foto Bunga Panen{" "}
                  <span className="font-normal text-muted-foreground">(opsional)</span>
                </span>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 sm:gap-4">
                  {editForm.image ? (
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-container-low">
                      <Image
                        src={editForm.image}
                        alt="Pratinjau foto jadwal panen"
                        fill
                        unoptimized
                        className="object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setEditForm((prev) => ({ ...prev, image: null }))}
                        aria-label="Hapus foto jadwal panen"
                        className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-dark/80 text-white hover:bg-surface-dark"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                  <label
                    htmlFor="edit-harvest-image-input"
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-surface-container-lowest px-4 py-2.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-surface-container-low"
                  >
                    {isUploadingEditImage ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                        <span>Mengunggah...</span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-4 w-4 text-primary" aria-hidden="true" />
                        <span>{editForm.image ? "Ganti Foto Panen" : "Upload Foto Panen"}</span>
                      </>
                    )}
                  </label>
                  <input
                    id="edit-harvest-image-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isUploadingEditImage}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      void handleHarvestImageUpload(f, "edit");
                    }}
                    className="sr-only"
                  />
                </div>
              </div>
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-2.5">
                  <input
                    id="edit-harvest-active"
                    type="checkbox"
                    disabled={Boolean(editingItem.transferredAt)}
                    checked={editForm.isActive}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        isActive: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-border accent-primary disabled:opacity-60"
                  />
                  <label
                    htmlFor="edit-harvest-active"
                    className="cursor-pointer text-sm font-medium text-foreground"
                  >
                    Aktif untuk pre-order
                  </label>
                </div>
                {editingItem.transferredAt && (
                  <p className="text-xs text-muted-foreground">
                    Jadwal ditutup karena sisa panen sudah dipindah ke stok.
                  </p>
                )}
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* Modal Detail & Daftar Pre-Order Florist */}
      <Modal
        isOpen={isDetailModalOpen}
        onClose={handleCloseDetailModal}
        headerVariant="dark"
        title="Daftar Pre-Order"
        subtitle={
          selectedAnnouncement
            ? `${selectedAnnouncement.flowerName} (${selectedAnnouncement.variety || "Standar"}) · ${formatDate(selectedAnnouncement.harvestDate)}`
            : undefined
        }
        size="md"
        footer={
          <button
            type="button"
            onClick={handleCloseDetailModal}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low sm:w-auto"
          >
            Tutup
          </button>
        }
      >
        <div className="space-y-4">
          {detailSuccess && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-xl border border-success/25 bg-success/10 p-3 text-xs text-success"
            >
              <span className="min-w-0 break-words">{detailSuccess}</span>
              <button
                type="button"
                onClick={() => setDetailSuccess(null)}
                className="shrink-0 font-semibold underline"
              >
                Tutup
              </button>
            </div>
          )}
          {detailError && (
            <div
              role="alert"
              className="rounded-xl border border-error/30 bg-error/5 p-3 text-xs text-error"
            >
              {detailError}
            </div>
          )}
          {!isLoadingDetail &&
            selectedAnnouncement &&
            selectedHasPendingPreOrders &&
            selectedWithinDepositWindow && (
              <div
                role="alert"
                className="space-y-2.5 rounded-xl border border-warning/30 bg-warning/10 p-3.5 text-xs leading-relaxed text-warning"
              >
                {selectedHasCommittedPreOrders ? (
                  <p>
                    Tanggal panen kurang dari {PREORDER_DEPOSIT_DEADLINE_DAYS}{" "}
                    hari lagi dan sudah terkunci oleh pre-order yang dikonfirmasi
                    atau dibayar. Pre-order yang masih menunggu tidak dapat
                    disetujui dan perlu ditolak.
                  </p>
                ) : (
                  <>
                    <p>
                      Tanggal panen kurang dari {PREORDER_DEPOSIT_DEADLINE_DAYS}{" "}
                      hari lagi sehingga pre-order menunggu belum memenuhi masa
                      bayar DP {PREORDER_DEPOSIT_DEADLINE_DAYS} hari. Anda dapat
                      memundurkan tanggal panen terlebih dahulu melalui Edit
                      Jadwal, atau menolak pre-order yang menunggu.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const matched = announcements.find(
                          (a) => a.id === selectedAnnouncement.id,
                        );
                        const fallbackItem: HarvestAnnouncementItem =
                          matched ?? {
                            ...selectedAnnouncement,
                            _count: {
                              preOrders: selectedPreOrders.length,
                            },
                            pendingPreOrderCount: selectedPreOrders.filter(
                              (o) => o.status === "PENDING",
                            ).length,
                            committedPreOrderCount: selectedPreOrders.filter(
                              (o) =>
                                (
                                  COMMITTED_PREORDER_STATUSES as readonly string[]
                                ).includes(o.status),
                            ).length,
                          };
                        handleCloseDetailModal();
                        handleOpenEdit(fallbackItem);
                      }}
                      className="inline-flex min-h-9 items-center justify-center rounded-sm border border-warning/40 bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low"
                    >
                      Mundurkan Tanggal Panen
                    </button>
                  </>
                )}
              </div>
            )}
          {isLoadingDetail ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner message="Memuat daftar pesanan florist..." />
            </div>
          ) : !selectedAnnouncement?.preOrders ||
            selectedAnnouncement.preOrders.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Belum ada pre-order untuk jadwal panen ini.
            </div>
          ) : (
            <div className="space-y-3">
              {selectedAnnouncement.preOrders.map((order) => {
                const isActionLoading = actionLoadingId === order.id;
                return (
                  <div
                    key={order.id}
                    className="space-y-3 rounded-xl border border-border bg-surface-container-low/40 p-3.5 sm:p-4"
                  >
                    {/* Baris 1: Header Florist & Status Badge */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-foreground">
                          {order.florist.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <time dateTime={order.createdAt} className="tabular-nums">
                            {formatDate(order.createdAt)}
                          </time>
                        </p>
                      </div>
                      <div className="shrink-0">
                        <StatusBadge
                          status={order.status}
                          variant="preorder"
                          size="sm"
                        />
                      </div>
                    </div>

                    {/* Baris 2: Rincian Kuantitas & Tagihan */}
                    <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      <div className="flex min-w-0 items-baseline justify-between gap-2 px-3 py-2 sm:block sm:p-2.5">
                        <span className="shrink-0 text-[11px] text-muted-foreground sm:block">
                          Jumlah
                        </span>
                        <span className="min-w-0 break-words text-right font-bold tabular-nums text-foreground sm:mt-0.5 sm:block sm:text-left">
                          {order.quantity.toLocaleString("id-ID")} tangkai
                        </span>
                      </div>

                      <div className="flex min-w-0 items-baseline justify-between gap-2 px-3 py-2 sm:block sm:p-2.5">
                        <span className="shrink-0 text-[11px] text-muted-foreground sm:block">
                          Total
                        </span>
                        <span className="min-w-0 break-words text-right font-bold tabular-nums text-foreground sm:mt-0.5 sm:block sm:text-left">
                          {formatRupiah(order.totalPrice)}
                        </span>
                      </div>

                      <div className="flex min-w-0 items-baseline justify-between gap-2 px-3 py-2 sm:block sm:p-2.5">
                        <span className="shrink-0 text-[11px] text-muted-foreground sm:block">
                          DP 50%
                        </span>
                        <span className="min-w-0 break-words text-right font-bold tabular-nums text-foreground sm:mt-0.5 sm:block sm:text-left">
                          {formatRupiah(
                            order.depositAmount ||
                              Math.round(order.totalPrice * 0.5),
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Kurir & ongkir pilihan florist jika sudah dipilih saat pelunasan */}
                    {(order.selectedCourier ||
                      order.selectedService ||
                      (order.quotedShippingCost != null &&
                        order.quotedShippingCost > 0)) && (
                      <div className="space-y-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs">
                        {(order.selectedCourier || order.selectedService) && (
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                            <span className="shrink-0 text-muted-foreground">
                              Kurir Pilihan Florist
                            </span>
                            <span className="min-w-0 break-words text-right font-semibold uppercase text-foreground">
                              {[order.selectedCourier, order.selectedService]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                        )}
                        {order.quotedShippingCost != null &&
                          order.quotedShippingCost > 0 && (
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                              <span className="shrink-0 text-muted-foreground">
                                Ongkir Dibayar
                              </span>
                              <span className="text-right font-semibold tabular-nums text-foreground">
                                {formatRupiah(order.quotedShippingCost)}
                              </span>
                            </div>
                          )}
                      </div>
                    )}

                    {/* Catatan florist jika ada */}
                    {order.notes && (
                      <p className="break-words rounded-lg border border-border bg-surface px-3 py-2 text-xs italic text-muted-foreground">
                        &ldquo;{order.notes}&rdquo;
                      </p>
                    )}

                    {/* Alasan batal jika ada */}
                    {order.cancelReason && (
                      <p className="break-words rounded-lg border border-error/25 bg-error/5 px-3 py-2 text-xs text-error">
                        Alasan batal: {order.cancelReason}
                      </p>
                    )}

                    {/* Baris 3: Area Aksi dan Informasi Pengiriman */}
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-2.5">
                      {order.status === "PENDING" && (
                        <>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() =>
                              handleUpdatePreOrder(order.id, "CONFIRMED")
                            }
                            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-sm bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:flex-initial"
                          >
                            {isActionLoading && (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            )}
                            <span>Konfirmasi (DP 50%)</span>
                          </button>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() =>
                              handleUpdatePreOrder(order.id, "CANCELLED")
                            }
                            className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-error/30 bg-error/5 px-3.5 py-2 text-xs font-semibold text-error transition-colors hover:bg-error/10 disabled:opacity-50 sm:flex-initial"
                          >
                            Tolak
                          </button>
                        </>
                      )}

                      {order.status === "CONFIRMED" && (
                        <span className="w-full break-words rounded-sm border border-warning/25 bg-warning/10 px-3 py-1.5 text-center text-xs font-medium tabular-nums text-warning sm:w-auto sm:text-left">
                          Menunggu DP 50% · Batas{" "}
                          {order.depositDeadline
                            ? formatDate(order.depositDeadline)
                            : "belum ditentukan"}
                        </span>
                      )}

                      {order.status === "DEPOSIT_PAID" && (
                        <span className="w-full break-words rounded-sm border border-info/25 bg-info/10 px-3 py-1.5 text-center text-xs font-medium tabular-nums text-info sm:w-auto sm:text-left">
                          DP Diterima · Pelunasan maks.{" "}
                          {order.finalDeadline
                            ? formatDate(order.finalDeadline)
                            : "saat panen"}
                        </span>
                      )}

                      {order.status === "PAID" && !order.biteshipOrderId && (
                        <Link
                          href={`/supplier/shipments?tab=ready&orderId=${order.id}`}
                          className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
                        >
                          Atur Pengiriman
                        </Link>
                      )}

                      {order.biteshipOrderId && (
                        <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                          <div className="min-w-0 [&_p]:break-all">
                            <SupplierDeliveryStatus
                              status={order.status}
                              booked={true}
                              courier={order.courier}
                              trackingNumber={order.trackingNumber}
                              bookedAt={order.shippedAt}
                              deliveredAt={order.deliveredAt}
                            />
                          </div>
                          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                            <button
                              type="button"
                              onClick={() => {
                                const ord = order;
                                handleCloseDetailModal();
                                setTrackingPreOrder(ord);
                              }}
                              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 sm:flex-initial"
                            >
                              Lacak
                            </button>
                            <a
                              href={`/api/supplier/shipments/${order.id}/label`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container sm:flex-initial"
                            >
                              Label
                            </a>
                          </div>
                        </div>
                      )}

                      {order.status === "DELIVERED" && !order.biteshipOrderId && (
                        <span className="w-full break-words rounded-sm border border-success/20 bg-success/10 px-3 py-1.5 text-center text-xs tabular-nums text-success sm:w-auto sm:text-left">
                          Diterima {formatDate(order.deliveredAt || null)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingCancelPreOrderId)}
        onClose={() => {
          if (actionLoadingId) return;
          setPendingCancelPreOrderId(null);
          setCancelReasonDraft("");
          setCancelDialogError(null);
        }}
        onConfirm={(reason) => {
          if (pendingCancelPreOrderId && reason) {
            return submitPreOrderUpdate(
              pendingCancelPreOrderId,
              "CANCELLED",
              reason,
            );
          }
        }}
        title="Tolak Pre-Order Florist"
        description={
          cancelDialogError
            ? `Gagal menolak pre-order: ${cancelDialogError} Alasan yang Anda ketik tetap tersimpan agar dapat dicoba ulang.`
            : "Berikan alasan pembatalan untuk florist."
        }
        confirmLabel="Tolak Pre-Order"
        variant="danger"
        loading={Boolean(actionLoadingId)}
        inputConfig={{
          label: "Alasan pembatalan (min. 10 karakter)",
          placeholder:
            "Contoh: Hasil panen terdampak hujan lebat sehingga kuota berkurang.",
          defaultValue: cancelReasonDraft,
          minLength: 10,
          requiredMessage: "Alasan pembatalan minimal 10 karakter.",
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingDeleteAnnouncement)}
        onClose={() => setPendingDeleteAnnouncement(null)}
        onConfirm={handleConfirmDeleteAnnouncement}
        title="Hapus Jadwal Panen"
        description={
          pendingDeleteAnnouncement
            ? `Jadwal panen "${pendingDeleteAnnouncement.name}" akan dihapus permanen.`
            : ""
        }
        confirmLabel="Hapus Jadwal"
        variant="danger"
        loading={Boolean(deletingId)}
      />

      {/* MODAL TRANSFER SISA PANEN KE STOK BIASA (QC SUPPLIER) */}
      <Modal
        isOpen={Boolean(transferringItem)}
        onClose={() => !isTransferring && setTransferringItem(null)}
        headerVariant="dark"
        title="Masukkan Sisa ke Stok"
        subtitle={
          transferringItem
            ? `${transferringItem.flowerName} · ${transferringItem.variety || "Standar"}`
            : undefined
        }
        size="md"
        footer={
          transferringItem ? (
            <>
              <button
                type="button"
                disabled={isTransferring}
                onClick={() => setTransferringItem(null)}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:flex-initial"
              >
                Batal
              </button>
              <button
                type="submit"
                form="transfer-harvest-form"
                disabled={isTransferring}
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:flex-initial"
              >
                {isTransferring && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>Masukkan ke Stok Biasa</span>
              </button>
            </>
          ) : undefined
        }
      >
        {transferringItem && (
          <div className="space-y-5">
            {transferError && (
              <div
                role="alert"
                className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
              >
                {transferError}
              </div>
            )}

            {isTransferringPreHarvest && (
              <div
                role="alert"
                className="rounded-xl border border-warning/30 bg-warning/10 p-3.5 text-xs leading-relaxed text-warning"
              >
                Jadwal panen ini belum tiba (
                {formatDate(transferringItem.harvestDate)}). Memindahkan sisa
                panen ke stok biasa bersifat permanen dan langsung menutup
                jadwal ini untuk pre-order baru.
              </div>
            )}

            <div className="overflow-hidden rounded-md border border-border bg-surface-container-low">
              <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="flex min-w-0 items-baseline justify-between gap-2 px-3.5 py-2.5 sm:block sm:py-3">
                  <p className="shrink-0 text-xs font-medium text-muted-foreground">
                    Estimasi Panen
                  </p>
                  <p className="text-right text-sm font-bold tabular-nums text-foreground sm:mt-1 sm:text-left sm:text-base">
                    {transferringItem.estimatedQuantity.toLocaleString("id-ID")}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      tangkai
                    </span>
                  </p>
                </div>
                <div className="flex min-w-0 items-baseline justify-between gap-2 px-3.5 py-2.5 sm:block sm:py-3">
                  <p className="shrink-0 text-xs font-medium text-muted-foreground">
                    Dipesan Pre-Order
                  </p>
                  <p className="text-right text-sm font-bold tabular-nums text-foreground sm:mt-1 sm:text-left sm:text-base">
                    {(transferringItem.totalReservedQuantity ?? 0).toLocaleString(
                      "id-ID",
                    )}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      tangkai
                    </span>
                  </p>
                </div>
                <div className="flex min-w-0 items-baseline justify-between gap-2 bg-primary/5 px-3.5 py-2.5 sm:block sm:py-3">
                  <p className="shrink-0 text-xs font-medium text-foreground">
                    Sisa Tersedia
                  </p>
                  <p className="text-right text-sm font-bold tabular-nums text-primary sm:mt-1 sm:text-left sm:text-base">
                    {transferMaxQty.toLocaleString("id-ID")}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      tangkai
                    </span>
                  </p>
                </div>
              </div>
              <p className="border-t border-border px-3.5 py-2.5 text-xs text-muted-foreground sm:px-4">
                Sisa layak jual akan masuk ke Stok Bunga dan jadwal ini otomatis
                ditutup.
              </p>
            </div>

            <form
              id="transfer-harvest-form"
              onSubmit={handleTransferToStock}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="transfer-qc-qty"
                    className="block text-sm font-medium text-foreground"
                  >
                    Jumlah Layak Jual (QC){" "}
                    <span className="text-error" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="transfer-qc-qty"
                      name="quantity"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={transferMaxQty}
                      required
                      aria-describedby="transfer-qc-qty-hint"
                      value={transferQty}
                      onChange={(e) => setTransferQty(e.target.value)}
                      className="input-field pr-16 tabular-nums"
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                      tangkai
                    </span>
                  </div>
                  <p
                    id="transfer-qc-qty-hint"
                    className={`mt-1.5 text-xs leading-relaxed tabular-nums ${
                      parsedTransferQty !== null &&
                      parsedTransferQty >= 1 &&
                      parsedTransferQty < transferMaxQty
                        ? "font-medium text-warning"
                        : "text-muted-foreground"
                    }`}
                  >
                    {parsedTransferQty !== null &&
                    parsedTransferQty >= 1 &&
                    parsedTransferQty < transferMaxQty
                      ? `${(transferMaxQty - parsedTransferQty).toLocaleString("id-ID")} tangkai disisihkan (rusak / tidak lolos QC).`
                      : parsedTransferQty === transferMaxQty
                        ? "Seluruh sisa kuota lolos QC dan siap digabung."
                        : `Maksimal ${transferMaxQty.toLocaleString("id-ID")} tangkai.`}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="transfer-qc-price"
                    className="block text-sm font-medium text-foreground"
                  >
                    Harga Jual per Tangkai{" "}
                    <span className="text-error" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                      Rp
                    </span>
                    <input
                      id="transfer-qc-price"
                      name="pricePerUnit"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={500}
                      required
                      aria-describedby="transfer-qc-price-hint"
                      value={transferPrice}
                      onChange={(e) => setTransferPrice(e.target.value)}
                      className="input-field pl-10 tabular-nums"
                    />
                  </div>
                  <p
                    id="transfer-qc-price-hint"
                    className="mt-1.5 text-xs leading-relaxed tabular-nums text-muted-foreground"
                  >
                    {parsedTransferPrice !== null && parsedTransferPrice >= 0
                      ? `${formatRupiah(parsedTransferPrice)} / tangkai`
                      : "Masukkan harga jual per tangkai."}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="transfer-qc-notes"
                  className="block text-sm font-medium text-foreground"
                >
                  Catatan QC{" "}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </label>
                <textarea
                  id="transfer-qc-notes"
                  name="qcNotes"
                  rows={2}
                  maxLength={500}
                  placeholder="Contoh: 15 tangkai layu/patah saat panen, sisanya grade A."
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  className="input-field mt-1.5 w-full"
                />
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* MODAL PELACAKAN PENGIRIMAN PRE-ORDER UNTUK SUPPLIER */}
      {trackingPreOrder && (
        <ShipmentTrackingModal
          isOpen={Boolean(trackingPreOrder)}
          onClose={() => setTrackingPreOrder(null)}
          shipmentId={trackingPreOrder.id}
          orderNumber={`PO-${trackingPreOrder.id.slice(-8).toUpperCase()}`}
          orderType="PREORDER"
          courierName={trackingPreOrder.courier}
          trackingNumber={trackingPreOrder.trackingNumber}
          currentStatus={trackingPreOrder.status}
          recipientName={trackingPreOrder.florist?.name}
          shippedAt={trackingPreOrder.shippedAt}
          deliveredAt={trackingPreOrder.deliveredAt}
          userRole="SUPPLIER"
          onStatusUpdated={() => {
            void fetchAnnouncements(true);
          }}
        />
      )}
    </div>
  );
}

export default function SupplierHarvestAnnouncementsPage() {
  return (
    <Suspense
      fallback={
        <LoadingSpinner message="Memuat jadwal & rencana panen kebun..." />
      }
    >
      <SupplierHarvestAnnouncementsContent />
    </Suspense>
  );
}
