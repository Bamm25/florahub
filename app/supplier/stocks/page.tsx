"use client";

import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingSpinner,
  Pagination,
  SearchInput,
} from "@/components/ui";
import Modal from "@/components/forms/Modal";
import {
  createSupplierStock,
  deleteSupplierStock,
  StockItem,
  updateSupplierStock,
} from "@/lib/api/supplier";
import { uploadMediaFile } from "@/lib/api/florist";
import { fetchPaginatedCollection } from "@/lib/fetchPaginatedCollection";
import { formatDate, formatRupiah } from "@/lib/utils/formatters";
import {
  Edit2,
  ImagePlus,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";

const ITEMS_PER_PAGE = 10;

interface StockFormState {
  name: string;
  variety: string;
  unit: string;
  pricePerUnit: string;
  quantity: string;
  image: string | null;
}

interface EditStockFormState extends StockFormState {
  isAvailable: boolean;
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export default function SupplierStocksPage() {
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filter, Pencarian & Paginasi
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  // Modal Tambah Stok State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);
  const [isUploadingAddImage, setIsUploadingAddImage] = useState(false);
  const [addForm, setAddForm] = useState<StockFormState>({
    name: "",
    variety: "",
    unit: "tangkai",
    pricePerUnit: "10000",
    quantity: "50",
    image: null,
  });
  const [addError, setAddError] = useState<string | null>(null);

  // Modal Edit Stok State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedStock, setSelectedStock] = useState<StockItem | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [isUploadingEditImage, setIsUploadingEditImage] = useState(false);
  const [editForm, setEditForm] = useState<EditStockFormState>({
    name: "",
    variety: "",
    unit: "tangkai",
    pricePerUnit: "0",
    quantity: "0",
    image: null,
    isAvailable: true,
  });
  const [editError, setEditError] = useState<string | null>(null);

  // Umpan balik non-blocking & Hapus stok
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [pendingDeleteStock, setPendingDeleteStock] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const fetchStocks = async (silent = false) => {
    try {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      const list = await fetchPaginatedCollection<StockItem>(
        "/api/supplier/stocks",
        "stocks",
      );
      setStocks(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat katalog stok bunga",
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void fetchStocks(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Ringkasan KPI
  const summaryStats = useMemo(() => {
    const total = stocks.length;
    const available = stocks.filter(
      (s) => s.isAvailable && s.quantity > 0,
    ).length;
    const low = stocks.filter(
      (s) => s.isAvailable && s.quantity > 0 && s.quantity < 50,
    ).length;
    const out = stocks.filter(
      (s) => s.quantity === 0 || !s.isAvailable,
    ).length;
    return { total, available, low, out };
  }, [stocks]);

  // Filter stok berdasarkan pencarian teks dan tab filter yang aktif
  const filteredStocks = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    return stocks.filter((stock) => {
      const matchesSearch =
        !keyword ||
        stock.name.toLowerCase().includes(keyword) ||
        (stock.variety?.toLowerCase().includes(keyword) ?? false);
      if (!matchesSearch) return false;

      if (activeFilter === "AVAILABLE") {
        return stock.isAvailable && stock.quantity > 0;
      }
      if (activeFilter === "LOW_STOCK") {
        return stock.isAvailable && stock.quantity > 0 && stock.quantity < 50;
      }
      if (activeFilter === "OUT_OF_STOCK") {
        return stock.quantity === 0 || !stock.isAvailable;
      }
      return true;
    });
  }, [stocks, searchQuery, activeFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredStocks.length / ITEMS_PER_PAGE),
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStocks = useMemo(() => {
    const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredStocks.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredStocks, safePage]);

  // Hitung jumlah item untuk badge di FilterBar
  const filterOptions = [
    { id: "ALL", label: "Semua", count: summaryStats.total },
    {
      id: "AVAILABLE",
      label: "Tersedia",
      count: summaryStats.available,
    },
    {
      id: "LOW_STOCK",
      label: "Menipis (< 50)",
      count: summaryStats.low,
    },
    {
      id: "OUT_OF_STOCK",
      label: "Habis / Nonaktif",
      count: summaryStats.out,
    },
  ];

  const handleCreateStock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmittingAdd(true);
      setAddError(null);
      setActionError(null);
      if (!addForm.name.trim()) throw new Error("Nama bunga wajib diisi");
      if (!addForm.variety.trim())
        throw new Error("Varietas bunga wajib diisi");
      if (!addForm.unit.trim()) throw new Error("Satuan wajib diisi");
      const parsedQuantity = parseNonNegativeInt(addForm.quantity);
      if (parsedQuantity === null)
        throw new Error("Jumlah stok awal wajib berupa angka bulat minimal 0");
      const parsedPrice = parseNonNegativeInt(addForm.pricePerUnit);
      if (parsedPrice === null)
        throw new Error("Harga per satuan wajib berupa angka bulat minimal 0");

      const createdName = addForm.name.trim();
      await createSupplierStock({
        name: createdName,
        variety: addForm.variety.trim(),
        unit: addForm.unit.trim() || "tangkai",
        pricePerUnit: parsedPrice,
        quantity: parsedQuantity,
        image: addForm.image || null,
      });

      setIsAddModalOpen(false);
      setAddForm({
        name: "",
        variety: "",
        unit: "tangkai",
        pricePerUnit: "10000",
        quantity: "50",
        image: null,
      });
      setActionSuccess(`Stok "${createdName}" berhasil ditambahkan ke katalog.`);
      await fetchStocks(true);
      setCurrentPage(1);
    } catch (err) {
      setAddError(
        err instanceof Error ? err.message : "Gagal menambahkan stok bunga",
      );
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  // Handler upload gambar stok ke R2
  const handleStockImageUpload = async (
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
        err instanceof Error ? err.message : "Gagal mengunggah foto bunga",
      );
    } finally {
      setUploading(false);
    }
  };

  // Handler buka modal edit
  const handleOpenEdit = (stock: StockItem) => {
    setSelectedStock(stock);
    setEditForm({
      name: stock.name,
      variety: stock.variety || "",
      unit: stock.unit,
      pricePerUnit: String(stock.pricePerUnit),
      quantity: String(stock.quantity),
      image: stock.image ?? null,
      isAvailable: stock.isAvailable,
    });
    setEditError(null);
    setIsEditModalOpen(true);
  };

  const handleUpdateStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStock) return;
    try {
      setIsSubmittingEdit(true);
      setEditError(null);
      setActionError(null);
      const trimmedName = editForm.name.trim();
      const trimmedVariety = editForm.variety.trim();
      const trimmedUnit = editForm.unit.trim();
      const parsedQuantity = parseNonNegativeInt(editForm.quantity);
      const parsedPrice = parseNonNegativeInt(editForm.pricePerUnit);
      if (!trimmedName) throw new Error("Nama bunga wajib diisi");
      if (!trimmedVariety) throw new Error("Varietas bunga wajib diisi");
      if (!trimmedUnit) throw new Error("Satuan wajib diisi");
      if (parsedQuantity === null)
        throw new Error("Jumlah stok wajib berupa angka bulat minimal 0");
      if (parsedPrice === null)
        throw new Error("Harga per satuan wajib berupa angka bulat minimal 0");

      await updateSupplierStock(selectedStock.id, {
        name: trimmedName,
        variety: trimmedVariety,
        unit: trimmedUnit,
        pricePerUnit: parsedPrice,
        quantity: parsedQuantity,
        image: editForm.image ?? null,
        isAvailable: editForm.isAvailable,
      });
      setIsEditModalOpen(false);
      setSelectedStock(null);
      setActionSuccess(`Perubahan pada "${trimmedName}" berhasil disimpan.`);
      await fetchStocks(true);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : "Gagal memperbarui data stok",
      );
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // Handler hapus stok
  const handleConfirmDeleteStock = async () => {
    if (!pendingDeleteStock) return;
    const deletedName = pendingDeleteStock.name;
    setActionError(null);
    setActionSuccess(null);
    try {
      setDeletingId(pendingDeleteStock.id);
      await deleteSupplierStock(pendingDeleteStock.id);
      setActionSuccess(`Stok "${deletedName}" berhasil dihapus dari katalog.`);
      await fetchStocks(true);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal menghapus stok bunga",
      );
    } finally {
      setDeletingId(null);
      setPendingDeleteStock(null);
    }
  };

  if (isLoading) {
    return <LoadingSpinner message="Memuat katalog stok bunga..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Katalog Stok Gagal Dimuat"
        error={error}
        onRetry={() => void fetchStocks()}
      />
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Header Editorial Gelap */}
      <div className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Stok Bunga
          </h1>
          <p className="mt-1.5 text-sm text-white/65 tabular-nums">
            {summaryStats.available} tersedia · {summaryStats.low} menipis
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void fetchStocks(true)}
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
            Tambah Stok
          </button>
        </div>
      </div>

      {/* Ringkasan KPI 4-sel */}
      <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-4">
        <div className="min-w-0 border-b border-r border-border p-4 sm:p-5 lg:border-b-0">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Total Varietas
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
            {summaryStats.total}
          </p>
        </div>
        <div className="min-w-0 border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Tersedia
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-success sm:text-3xl">
            {summaryStats.available}
          </p>
        </div>
        <div className="min-w-0 border-r border-border p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Menipis (&lt; 50)
          </p>
          <p
            className={`mt-2 break-words text-2xl font-bold tabular-nums sm:text-3xl ${
              summaryStats.low > 0 ? "text-warning" : "text-foreground"
            }`}
          >
            {summaryStats.low}
          </p>
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase leading-snug tracking-wider text-muted-foreground sm:text-xs">
            Habis / Nonaktif
          </p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-muted-foreground sm:text-3xl">
            {summaryStats.out}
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

      {/* Bar Pencarian & Filter Kategori */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SearchInput
          value={searchQuery}
          onChange={(value) => {
            setSearchQuery(value);
            setCurrentPage(1);
          }}
          placeholder="Cari nama bunga atau varietas..."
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

      {/* Tabel Data Stok */}
      {filteredStocks.length === 0 ? (
        <EmptyState
          title={
            searchQuery || activeFilter !== "ALL"
              ? "Tidak ada stok yang cocok"
              : "Belum ada stok bunga"
          }
          description={
            searchQuery || activeFilter !== "ALL"
              ? "Ubah kata kunci atau filter status."
              : "Tambahkan stok bunga agar florist dapat memesan."
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Kartu Stok Mobile (< md) */}
          <div className="space-y-3 md:hidden">
            {paginatedStocks.map((stock) => {
              const isLow = stock.isAvailable && stock.quantity > 0 && stock.quantity < 50;
              const isOut = stock.quantity === 0 || !stock.isAvailable;
              const hasDependencies =
                (stock._count?.transactions ||
                  stock._count?.stockTransactions ||
                  0) > 0 || (stock._count?.floristInventories || 0) > 0;
              return (
                <article
                  key={stock.id}
                  className="space-y-3 rounded-2xl border border-border bg-surface p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-container-low">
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
                        <p className="break-words text-sm font-semibold text-foreground">
                          {stock.name}
                        </p>
                        <p className="break-words text-xs text-muted-foreground">
                          {stock.variety || "Standar"}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-container px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" aria-hidden="true" />
                          <span>Habis / Nonaktif</span>
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2.5 py-0.5 text-[11px] font-medium text-warning">
                          <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                          <span>Menipis</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-success/20 bg-success/10 px-2.5 py-0.5 text-[11px] font-medium text-success">
                          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                          <span>Tersedia</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl border border-border bg-surface-container-lowest text-xs">
                    <div className="min-w-0 p-3">
                      <p className="text-[11px] text-muted-foreground">Jumlah Stok</p>
                      <p className="mt-0.5 break-words font-bold tabular-nums text-foreground">
                        {stock.quantity.toLocaleString("id-ID")}{" "}
                        <span className="font-normal text-muted-foreground">
                          {stock.unit}
                        </span>
                      </p>
                    </div>
                    <div className="min-w-0 p-3">
                      <p className="text-[11px] text-muted-foreground">Harga / Satuan</p>
                      <p className="mt-0.5 break-words font-bold tabular-nums text-foreground">
                        {formatRupiah(stock.pricePerUnit)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <p className="text-xs text-muted-foreground">
                      <time dateTime={stock.updatedAt} className="tabular-nums">
                        Diperbarui {formatDate(stock.updatedAt)}
                      </time>
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(stock)}
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container"
                        aria-label={`Ubah stok ${stock.name}`}
                      >
                        <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === stock.id || hasDependencies}
                        onClick={() =>
                          setPendingDeleteStock({
                            id: stock.id,
                            name: stock.name,
                          })
                        }
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-sm border border-error/30 bg-error/5 px-3 py-1.5 text-xs font-semibold text-error transition-colors hover:bg-error/10 disabled:cursor-not-allowed disabled:opacity-40"
                        title={
                          hasDependencies
                            ? "Stok sudah memiliki riwayat transaksi/inventori florist. Gunakan Ubah lalu nonaktifkan ketersediaan."
                            : "Hapus Stok"
                        }
                        aria-label={`Hapus stok ${stock.name}`}
                      >
                        {deletingId === stock.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Tabel Data Stok Desktop (>= md) */}
          <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
            <div
              role="region"
              aria-label="Tabel katalog stok bunga"
              className="overflow-x-auto overscroll-x-contain"
            >
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-container-lowest text-xs font-medium uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Bunga &amp; Varietas
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Jumlah Stok
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Harga / Satuan
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5 lg:px-6 lg:py-4">
                      Pembaruan
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right lg:px-6 lg:py-4">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedStocks.map((stock) => {
                    const isLow = stock.isAvailable && stock.quantity > 0 && stock.quantity < 50;
                    const isOut = stock.quantity === 0 || !stock.isAvailable;
                    const hasDependencies =
                      (stock._count?.transactions ||
                        stock._count?.stockTransactions ||
                        0) > 0 || (stock._count?.floristInventories || 0) > 0;
                    return (
                      <tr
                        key={stock.id}
                        className="hover:bg-surface-container-lowest/50"
                      >
                        <td className="px-4 py-3.5 lg:px-6 lg:py-4">
                          <div className="flex items-center gap-3.5">
                            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-container-low">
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
                              <p className="font-semibold text-foreground">
                                {stock.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {stock.variety || "Standar"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 lg:px-6 lg:py-4">
                          <span className="font-bold tabular-nums text-foreground">
                            {stock.quantity.toLocaleString("id-ID")}
                          </span>{" "}
                          <span className="text-xs text-muted-foreground">
                            {stock.unit}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-medium tabular-nums text-foreground lg:px-6 lg:py-4">
                          {formatRupiah(stock.pricePerUnit)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 lg:px-6 lg:py-4">
                          {isOut ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-container px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" aria-hidden="true" />
                              <span>Habis / Nonaktif</span>
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2.5 py-0.5 text-xs font-medium text-warning">
                              <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" />
                              <span>Menipis</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/20 bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success">
                              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                              <span>Tersedia</span>
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground lg:px-6 lg:py-4">
                          <time dateTime={stock.updatedAt} className="tabular-nums">
                            {formatDate(stock.updatedAt)}
                          </time>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right lg:px-6 lg:py-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(stock)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground"
                              title="Ubah Stok"
                              aria-label={`Ubah stok ${stock.name}`}
                            >
                              <Edit2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === stock.id || hasDependencies}
                              onClick={() =>
                                setPendingDeleteStock({
                                  id: stock.id,
                                  name: stock.name,
                                })
                              }
                              className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-error/10 hover:text-error disabled:cursor-not-allowed disabled:opacity-40"
                              title={
                                hasDependencies
                                  ? "Stok sudah memiliki riwayat transaksi/inventori florist. Gunakan Ubah lalu nonaktifkan ketersediaan."
                                  : "Hapus Stok"
                              }
                              aria-label={`Hapus stok ${stock.name}`}
                            >
                              {deletingId === stock.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              )}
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
            ariaLabel="Navigasi halaman katalog stok bunga"
          />
        </div>
      )}

      {/* Modal Tambah Stok Bunga */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmittingAdd && setIsAddModalOpen(false)}
        headerVariant="dark"
        title="Tambah Stok"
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
              form="add-stock-form"
              disabled={isSubmittingAdd || isUploadingAddImage}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:flex-initial"
            >
              {isSubmittingAdd && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>Simpan Stok</span>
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
        <form id="add-stock-form" onSubmit={handleCreateStock} className="space-y-4">
          <div>
            <label
              htmlFor="add-stock-name"
              className="block text-sm font-medium text-foreground"
            >
              Nama Bunga <span className="text-error" aria-hidden="true">*</span>
            </label>
            <input
              id="add-stock-name"
              type="text"
              required
              placeholder="Contoh: Mawar Semi Holland"
              value={addForm.name}
              onChange={(e) =>
                setAddForm((prev) => ({ ...prev, name: e.target.value }))
              }
              className="input-field mt-1.5 w-full"
            />
          </div>
          <div>
            <label
              htmlFor="add-stock-variety"
              className="block text-sm font-medium text-foreground"
            >
              Varietas / Warna{" "}
              <span className="text-error" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="add-stock-variety"
              type="text"
              required
              placeholder="Contoh: Merah Sexy Red / Putih Avalon"
              value={addForm.variety}
              onChange={(e) =>
                setAddForm((prev) => ({ ...prev, variety: e.target.value }))
              }
              className="input-field mt-1.5 w-full"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-stock-unit"
                className="block text-sm font-medium text-foreground"
              >
                Satuan <span className="text-error" aria-hidden="true">*</span>
              </label>
              <input
                id="add-stock-unit"
                type="text"
                required
                placeholder="tangkai / ikat"
                value={addForm.unit}
                onChange={(e) =>
                  setAddForm((prev) => ({ ...prev, unit: e.target.value }))
                }
                className="input-field mt-1.5 w-full"
              />
            </div>
            <div>
              <label
                htmlFor="add-stock-qty"
                className="block text-sm font-medium text-foreground"
              >
                Jumlah Stok Awal{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="add-stock-qty"
                type="number"
                inputMode="numeric"
                min="0"
                required
                value={addForm.quantity}
                onChange={(e) =>
                  setAddForm((prev) => ({
                    ...prev,
                    quantity: e.target.value,
                  }))
                }
                className="input-field mt-1.5 w-full tabular-nums"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="add-stock-price"
              className="block text-sm font-medium text-foreground"
            >
              Harga per Satuan (Rp){" "}
              <span className="text-error" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="add-stock-price"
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
          <div>
            <span className="block text-sm font-medium text-foreground">
              Foto Bunga{" "}
              <span className="font-normal text-muted-foreground">(opsional)</span>
            </span>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 sm:gap-4">
              {addForm.image ? (
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-container-low">
                  <Image
                    src={addForm.image}
                    alt="Pratinjau foto stok bunga"
                    fill
                    unoptimized
                    className="object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setAddForm((prev) => ({ ...prev, image: null }))}
                    aria-label="Hapus foto bunga"
                    className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-dark/80 text-white hover:bg-surface-dark"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
              <label
                htmlFor="add-stock-image-input"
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
                    <span>{addForm.image ? "Ganti Foto Bunga" : "Upload Foto Bunga"}</span>
                  </>
                )}
              </label>
              <input
                id="add-stock-image-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={isUploadingAddImage}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void handleStockImageUpload(f, "add");
                }}
                className="sr-only"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Stok Bunga */}
      <Modal
        isOpen={isEditModalOpen && Boolean(selectedStock)}
        onClose={() => !isSubmittingEdit && setIsEditModalOpen(false)}
        headerVariant="dark"
        title="Ubah Stok"
        size="md"
        footer={
          selectedStock ? (
            <>
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={() => setIsEditModalOpen(false)}
                className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:flex-initial"
              >
                Batal
              </button>
              <button
                type="submit"
                form="edit-stock-form"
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
        {selectedStock && (
          <div className="space-y-4">
            {editError && (
              <div
                role="alert"
                className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
              >
                {editError}
              </div>
            )}
            <form id="edit-stock-form" onSubmit={handleUpdateStock} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-stock-name"
                  className="block text-sm font-medium text-foreground"
                >
                  Nama Bunga <span className="text-error" aria-hidden="true">*</span>
                </label>
                <input
                  id="edit-stock-name"
                  type="text"
                  required
                  value={editForm.name || ""}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="input-field mt-1.5 w-full"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-stock-variety"
                  className="block text-sm font-medium text-foreground"
                >
                  Varietas <span className="text-error" aria-hidden="true">*</span>
                </label>
                <input
                  id="edit-stock-variety"
                  type="text"
                  required
                  value={editForm.variety || ""}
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
                    htmlFor="edit-stock-unit"
                    className="block text-sm font-medium text-foreground"
                  >
                    Satuan <span className="text-error" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="edit-stock-unit"
                    type="text"
                    required
                    value={editForm.unit || ""}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, unit: e.target.value }))
                    }
                    className="input-field mt-1.5 w-full"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-stock-qty"
                    className="block text-sm font-medium text-foreground"
                  >
                    Jumlah Stok{" "}
                    <span className="text-error" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    id="edit-stock-qty"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    required
                    value={editForm.quantity}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        quantity: e.target.value,
                      }))
                    }
                    className="input-field mt-1.5 w-full tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="edit-stock-price"
                  className="block text-sm font-medium text-foreground"
                >
                  Harga per Satuan (Rp){" "}
                  <span className="text-error" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="edit-stock-price"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="500"
                  required
                  value={editForm.pricePerUnit}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      pricePerUnit: e.target.value,
                    }))
                  }
                  className="input-field mt-1.5 w-full tabular-nums"
                />
              </div>
              <div>
                <span className="block text-sm font-medium text-foreground">
                  Foto Bunga{" "}
                  <span className="font-normal text-muted-foreground">(opsional)</span>
                </span>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 sm:gap-4">
                  {editForm.image ? (
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-surface-container-low">
                      <Image
                        src={editForm.image}
                        alt="Pratinjau foto stok bunga"
                        fill
                        unoptimized
                        className="object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setEditForm((prev) => ({ ...prev, image: null }))}
                        aria-label="Hapus foto bunga"
                        className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-dark/80 text-white hover:bg-surface-dark"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                  <label
                    htmlFor="edit-stock-image-input"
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
                        <span>{editForm.image ? "Ganti Foto Bunga" : "Upload Foto Bunga"}</span>
                      </>
                    )}
                  </label>
                  <input
                    id="edit-stock-image-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isUploadingEditImage}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      void handleStockImageUpload(f, "edit");
                    }}
                    className="sr-only"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2.5 pt-2">
                <input
                  type="checkbox"
                  id="isAvailableCheck"
                  checked={editForm.isAvailable ?? true}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      isAvailable: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <label
                  htmlFor="isAvailableCheck"
                  className="text-sm font-medium text-foreground cursor-pointer"
                >
                  Tersedia untuk dipesan oleh florist
                </label>
              </div>
            </form>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingDeleteStock)}
        onClose={() => setPendingDeleteStock(null)}
        onConfirm={handleConfirmDeleteStock}
        title="Hapus Stok Bunga"
        description={
          pendingDeleteStock
            ? `Stok "${pendingDeleteStock.name}" akan dihapus permanen dari katalog.`
            : ""
        }
        confirmLabel="Hapus Stok"
        variant="danger"
        loading={Boolean(deletingId)}
      />
    </div>
  );
}
