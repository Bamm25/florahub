"use client";

import Modal from "@/components/forms/Modal";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import FilterBar from "@/components/ui/FilterBar";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import Pagination from "@/components/ui/Pagination";
import SearchInput from "@/components/ui/SearchInput";
import TabNavigation from "@/components/ui/TabNavigation";
import {
  createAdminCategory,
  createAdminCoupon,
  deleteAdminCategory,
  deleteAdminCoupon,
  fetchAdminCategories,
  fetchAdminCoupons,
  updateAdminCategory,
  updateAdminCoupon,
  type AdminCategoriesPage,
  type AdminCategoryItem,
  type AdminCouponItem,
  type AdminCouponsPage,
  type AdminCouponStatus,
  type AdminCouponType,
} from "@/lib/api/admin";
import { formatDateTime, formatRupiah } from "@/lib/utils/formatters";
import { Loader2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

type PromoTab = "COUPONS" | "CATEGORIES";
type CouponStatusFilter = "ALL" | AdminCouponStatus;
type CouponTypeFilter = "ALL" | AdminCouponType;

const couponStatusFilters: Array<{ id: CouponStatusFilter; label: string }> = [
  { id: "ALL", label: "Semua" },
  { id: "ACTIVE", label: "Aktif" },
  { id: "EXPIRED", label: "Kedaluwarsa" },
  { id: "INACTIVE", label: "Nonaktif" },
];

const couponTypeFilters: Array<{ id: CouponTypeFilter; label: string }> = [
  { id: "ALL", label: "Semua" },
  { id: "PERCENTAGE", label: "Persentase" },
  { id: "FIXED", label: "Nominal Tetap" },
  { id: "FREE_SHIPPING", label: "Gratis Ongkir" },
];

const categoryFilters = [
  { id: "ALL", label: "Semua" },
  { id: "ACTIVE", label: "Aktif" },
  { id: "INACTIVE", label: "Nonaktif" },
];

const validCouponStatusIds = new Set<string>(
  couponStatusFilters.map((item) => item.id),
);
const validCouponTypeIds = new Set<string>(
  couponTypeFilters.map((item) => item.id),
);
const validCategoryFilterIds = new Set(categoryFilters.map((item) => item.id));

function parsePositivePage(raw: string | null): number {
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : 1;
}

function getFreeShippingCap(coupon: AdminCouponItem): number | null {
  if (coupon.maxDiscount !== null && coupon.maxDiscount > 0) {
    return coupon.maxDiscount;
  }
  if (coupon.value > 0) {
    return coupon.value;
  }
  return null;
}

const couponTypeLabels: Record<AdminCouponType, string> = {
  PERCENTAGE: "Persentase",
  FIXED: "Potongan Tetap",
  FREE_SHIPPING: "Gratis Ongkir",
};

function toDateTimeLocal(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  const tzOffsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

function defaultEndDateTimeLocal(): string {
  const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const tzOffsetMs = nextMonth.getTimezoneOffset() * 60000;
  return new Date(nextMonth.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

function slugifyName(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

function getCouponUsageCount(coupon: AdminCouponItem): number {
  return Math.max(coupon.usageCount, coupon._count?.usages ?? 0);
}

function AdminCouponsAndCategoriesContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialTab: PromoTab =
    searchParams.get("tab")?.trim().toUpperCase() === "CATEGORIES"
      ? "CATEGORIES"
      : "COUPONS";
  const initialSearch = searchParams.get("search")?.trim() ?? "";

  const [activeTab, setActiveTab] = useState<PromoTab>(() => initialTab);
  const [couponStatus, setCouponStatus] = useState<CouponStatusFilter>(() => {
    const rawStatus = searchParams.get("status")?.trim().toUpperCase();
    if (rawStatus && validCouponStatusIds.has(rawStatus)) {
      return rawStatus as CouponStatusFilter;
    }
    const legacyFilter = searchParams.get("filter")?.trim().toUpperCase();
    if (
      initialTab === "COUPONS" &&
      legacyFilter &&
      validCouponStatusIds.has(legacyFilter)
    ) {
      return legacyFilter as CouponStatusFilter;
    }
    return "ALL";
  });
  const [couponTypeFilter, setCouponTypeFilter] = useState<CouponTypeFilter>(
    () => {
      const rawType = searchParams.get("type")?.trim().toUpperCase();
      if (rawType && validCouponTypeIds.has(rawType)) {
        return rawType as CouponTypeFilter;
      }
      const legacyFilter = searchParams.get("filter")?.trim().toUpperCase();
      if (
        initialTab === "COUPONS" &&
        legacyFilter &&
        validCouponTypeIds.has(legacyFilter)
      ) {
        return legacyFilter as CouponTypeFilter;
      }
      return "ALL";
    },
  );
  const [categoryFilterId, setCategoryFilterId] = useState(() => {
    const rawFilter = searchParams.get("filter")?.trim().toUpperCase();
    if (
      initialTab === "CATEGORIES" &&
      rawFilter &&
      validCategoryFilterIds.has(rawFilter)
    ) {
      return rawFilter;
    }
    return "ALL";
  });
  const [query, setQuery] = useState(() => initialSearch);
  const [search, setSearch] = useState(() => initialSearch);
  const [page, setPage] = useState(() =>
    parsePositivePage(searchParams.get("page")),
  );

  const [couponsData, setCouponsData] = useState<AdminCouponsPage | null>(null);
  const [categoriesData, setCategoriesData] =
    useState<AdminCategoriesPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [reactivatingCouponId, setReactivatingCouponId] = useState<
    string | null
  >(null);

  // State Modal Form Kupon
  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<AdminCouponItem | null>(
    null,
  );
  const [couponCode, setCouponCode] = useState("");
  const [couponName, setCouponName] = useState("");
  const [couponDesc, setCouponDesc] = useState("");
  const [couponType, setCouponType] = useState<AdminCouponType>("PERCENTAGE");
  const [couponValue, setCouponValue] = useState("10");
  const [couponMinPurchase, setCouponMinPurchase] = useState("");
  const [couponMaxDiscount, setCouponMaxDiscount] = useState("");
  const [couponUsageLimit, setCouponUsageLimit] = useState("");
  const [couponUsagePerUser, setCouponUsagePerUser] = useState("1");
  const [couponValidFrom, setCouponValidFrom] = useState(toDateTimeLocal);
  const [couponValidUntil, setCouponValidUntil] = useState(
    defaultEndDateTimeLocal,
  );
  const [couponIsActive, setCouponIsActive] = useState(true);
  const [couponFormError, setCouponFormError] = useState<string | null>(null);
  const [couponSaving, setCouponSaving] = useState(false);

  // State Modal Form Kategori
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] =
    useState<AdminCategoryItem | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categorySlug, setCategorySlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [categoryDesc, setCategoryDesc] = useState("");
  const [categoryIsActive, setCategoryIsActive] = useState(true);
  const [categoryFormError, setCategoryFormError] = useState<string | null>(
    null,
  );
  const [categorySaving, setCategorySaving] = useState(false);

  // State Modal Konfirmasi Hapus / Nonaktifkan
  const [deletingCoupon, setDeletingCoupon] = useState<AdminCouponItem | null>(
    null,
  );
  const [deletingCategory, setDeletingCategory] =
    useState<AdminCategoryItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Sinkronisasi state filter ke URL query string
  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (activeTab === "CATEGORIES") {
      nextParams.set("tab", "CATEGORIES");
      if (categoryFilterId !== "ALL") {
        nextParams.set("filter", categoryFilterId);
      }
    } else {
      if (couponStatus !== "ALL") nextParams.set("status", couponStatus);
      if (couponTypeFilter !== "ALL") nextParams.set("type", couponTypeFilter);
    }
    if (search) nextParams.set("search", search);
    if (page > 1) nextParams.set("page", String(page));

    const nextQuery = nextParams.toString();
    if (nextQuery !== searchParams.toString()) {
      const nextUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
      router.replace(nextUrl, { scroll: false });
    }
  }, [
    activeTab,
    couponStatus,
    couponTypeFilter,
    categoryFilterId,
    search,
    page,
    pathname,
    router,
    searchParams,
  ]);

  // Debounce pencarian teks 350ms
  useEffect(() => {
    if (query.trim() === search) return;
    const timer = window.setTimeout(() => {
      if (activeTab === "COUPONS") {
        setCouponsData(null);
      } else {
        setCategoriesData(null);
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
          if (activeTab === "COUPONS") {
            const res = await fetchAdminCoupons(
              {
                page,
                limit: 20,
                status: couponStatus === "ALL" ? undefined : couponStatus,
                type:
                  couponTypeFilter === "ALL" ? undefined : couponTypeFilter,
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
              setCouponsData(res);
              setError(null);
              setLoading(false);
              setRefreshing(false);
            }
          } else {
            const activeParam =
              categoryFilterId === "ACTIVE"
                ? true
                : categoryFilterId === "INACTIVE"
                  ? false
                  : undefined;

            const res = await fetchAdminCategories(
              {
                page,
                limit: 20,
                isActive: activeParam,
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
              setCategoriesData(res);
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
              : "Gagal memuat data promosi & kategori",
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
    couponStatus,
    couponTypeFilter,
    categoryFilterId,
    page,
    search,
    query,
    refreshKey,
  ]);

  const openCreateCouponModal = () => {
    setEditingCoupon(null);
    setCouponCode("");
    setCouponName("");
    setCouponDesc("");
    setCouponType("PERCENTAGE");
    setCouponValue("10");
    setCouponMinPurchase("");
    setCouponMaxDiscount("");
    setCouponUsageLimit("");
    setCouponUsagePerUser("1");
    setCouponValidFrom(toDateTimeLocal());
    setCouponValidUntil(defaultEndDateTimeLocal());
    setCouponIsActive(true);
    setCouponFormError(null);
    setCouponModalOpen(true);
  };

  const openEditCouponModal = (coupon: AdminCouponItem) => {
    setEditingCoupon(coupon);
    setCouponCode(coupon.code);
    setCouponName(coupon.name);
    setCouponDesc(coupon.description ?? "");
    setCouponType(coupon.type);
    if (coupon.type === "FREE_SHIPPING") {
      setCouponValue("0");
      const cap = getFreeShippingCap(coupon);
      setCouponMaxDiscount(cap !== null ? String(cap) : "");
    } else if (coupon.type === "FIXED") {
      setCouponValue(String(coupon.value));
      setCouponMaxDiscount("");
    } else {
      setCouponValue(String(coupon.value));
      setCouponMaxDiscount(
        coupon.maxDiscount !== null ? String(coupon.maxDiscount) : "",
      );
    }
    setCouponMinPurchase(
      coupon.minPurchase !== null ? String(coupon.minPurchase) : "",
    );
    setCouponUsageLimit(
      coupon.usageLimit !== null ? String(coupon.usageLimit) : "",
    );
    setCouponUsagePerUser(String(coupon.usagePerUser));
    setCouponValidFrom(toDateTimeLocal(coupon.validFrom));
    setCouponValidUntil(toDateTimeLocal(coupon.validUntil));
    setCouponIsActive(coupon.isActive);
    setCouponFormError(null);
    setCouponModalOpen(true);
  };

  const handleCouponTypeChange = (nextType: AdminCouponType) => {
    const prevType = couponType;
    setCouponType(nextType);
    if (nextType === "FREE_SHIPPING") {
      setCouponValue("0");
    } else if (nextType === "FIXED") {
      setCouponMaxDiscount("");
      if (prevType === "FREE_SHIPPING" && couponValue === "0") {
        setCouponValue("");
      }
    } else if (nextType === "PERCENTAGE") {
      if (prevType === "FREE_SHIPPING" && couponValue === "0") {
        setCouponValue("10");
      }
    }
  };

  const handleSaveCoupon = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (couponSaving) return;
    setCouponFormError(null);

    const trimmedCode = couponCode.replace(/\s+/g, "").toUpperCase();
    const trimmedName = couponName.trim();
    const trimmedDesc = couponDesc.trim();
    const numericValue =
      couponType === "FREE_SHIPPING" ? 0 : Number(couponValue);
    const numericPerUser = Number(couponUsagePerUser);

    if (trimmedCode.length < 3) {
      setCouponFormError("Kode kupon minimal 3 karakter.");
      return;
    }
    if (trimmedCode.length > 20) {
      setCouponFormError("Kode kupon maksimal 20 karakter.");
      return;
    }
    if (!trimmedName) {
      setCouponFormError("Nama kupon wajib diisi.");
      return;
    }
    if (trimmedName.length > 100) {
      setCouponFormError("Nama kupon maksimal 100 karakter.");
      return;
    }
    if (trimmedDesc.length > 500) {
      setCouponFormError("Deskripsi kupon maksimal 500 karakter.");
      return;
    }
    if (Number.isNaN(numericValue) || numericValue < 0) {
      setCouponFormError("Nilai potongan tidak valid.");
      return;
    }
    if (
      couponType === "PERCENTAGE" &&
      (numericValue < 1 || numericValue > 100)
    ) {
      setCouponFormError(
        "Untuk tipe Persentase, nilai harus antara 1 sampai 100.",
      );
      return;
    }
    if (couponType === "FIXED" && numericValue < 1) {
      setCouponFormError("Untuk tipe Nominal Tetap, nilai minimal Rp 1.");
      return;
    }
    if (
      Number.isNaN(numericPerUser) ||
      !Number.isInteger(numericPerUser) ||
      numericPerUser < 1
    ) {
      setCouponFormError("Batas pemakaian per pengguna minimal 1.");
      return;
    }

    const startIso = couponValidFrom
      ? new Date(couponValidFrom).toISOString()
      : new Date().toISOString();
    const endIso = couponValidUntil
      ? new Date(couponValidUntil).toISOString()
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    if (new Date(endIso) <= new Date(startIso)) {
      setCouponFormError(
        "Tanggal berakhir harus lebih besar dari tanggal mulai berlaku.",
      );
      return;
    }

    const parsedMin = couponMinPurchase.trim()
      ? Number(couponMinPurchase)
      : null;
    const parsedMax =
      couponType === "FIXED"
        ? null
        : couponMaxDiscount.trim()
          ? Number(couponMaxDiscount)
          : null;
    const parsedLimit = couponUsageLimit.trim()
      ? Number(couponUsageLimit)
      : null;

    if (parsedMin !== null && (Number.isNaN(parsedMin) || parsedMin < 0)) {
      setCouponFormError("Minimal belanja tidak boleh negatif.");
      return;
    }
    if (parsedMax !== null && (Number.isNaN(parsedMax) || parsedMax < 0)) {
      setCouponFormError("Batas maksimal potongan tidak boleh negatif.");
      return;
    }
    if (
      parsedLimit !== null &&
      (Number.isNaN(parsedLimit) ||
        !Number.isInteger(parsedLimit) ||
        parsedLimit < 1)
    ) {
      setCouponFormError("Kuota global harus berupa bilangan bulat minimal 1.");
      return;
    }
    if (editingCoupon && parsedLimit !== null) {
      const currentUsageCount = getCouponUsageCount(editingCoupon);
      if (currentUsageCount > 0 && parsedLimit < currentUsageCount) {
        setCouponFormError(
          `Kuota global tidak boleh kurang dari jumlah pemakaian saat ini (${currentUsageCount}x).`,
        );
        return;
      }
    }

    setCouponSaving(true);
    setNotice(null);
    try {
      const payload = {
        name: trimmedName,
        description: trimmedDesc ? trimmedDesc : null,
        type: couponType,
        value: couponType === "FREE_SHIPPING" ? 0 : Math.round(numericValue),
        minPurchase: parsedMin !== null ? Math.round(parsedMin) : null,
        maxDiscount: parsedMax !== null ? Math.round(parsedMax) : null,
        usageLimit: parsedLimit !== null ? Math.round(parsedLimit) : null,
        usagePerUser: Math.round(numericPerUser),
        validFrom: startIso,
        validUntil: endIso,
        isActive: couponIsActive,
      };

      if (editingCoupon) {
        const canEditCode = getCouponUsageCount(editingCoupon) === 0;
        await updateAdminCoupon(editingCoupon.id, {
          ...(canEditCode ? { code: trimmedCode } : {}),
          ...payload,
        });
        setNotice(`Kupon "${trimmedCode}" berhasil diperbarui.`);
      } else {
        await createAdminCoupon({
          code: trimmedCode,
          ...payload,
        });
        setNotice(`Kupon "${trimmedCode}" berhasil dibuat.`);
      }

      setCouponModalOpen(false);
      reload(Boolean(couponsData));
    } catch (err) {
      setCouponFormError(
        err instanceof Error ? err.message : "Gagal menyimpan kupon promosi.",
      );
    } finally {
      setCouponSaving(false);
    }
  };

  const openCreateCategoryModal = () => {
    setEditingCategory(null);
    setCategoryName("");
    setCategorySlug("");
    setSlugTouched(false);
    setCategoryDesc("");
    setCategoryIsActive(true);
    setCategoryFormError(null);
    setCategoryModalOpen(true);
  };

  const openEditCategoryModal = (category: AdminCategoryItem) => {
    setEditingCategory(category);
    setCategoryName(category.name);
    setCategorySlug(category.slug);
    setSlugTouched(true);
    setCategoryDesc(category.description ?? "");
    setCategoryIsActive(category.isActive);
    setCategoryFormError(null);
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (categorySaving) return;
    setCategoryFormError(null);

    const trimmedName = categoryName.trim();
    const trimmedSlug = categorySlug.trim();
    const trimmedDesc = categoryDesc.trim();
    if (!trimmedName) {
      setCategoryFormError("Nama kategori wajib diisi.");
      return;
    }
    if (trimmedName.length > 50) {
      setCategoryFormError("Nama kategori maksimal 50 karakter.");
      return;
    }
    if (!trimmedSlug) {
      setCategoryFormError("Slug kategori wajib diisi.");
      return;
    }
    if (trimmedSlug.length > 50) {
      setCategoryFormError("Slug kategori maksimal 50 karakter.");
      return;
    }
    if (!/^[a-z0-9-]+$/.test(trimmedSlug)) {
      setCategoryFormError(
        "Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung (-).",
      );
      return;
    }
    if (trimmedDesc.length > 500) {
      setCategoryFormError("Deskripsi kategori maksimal 500 karakter.");
      return;
    }

    setCategorySaving(true);
    setNotice(null);
    try {
      const payload = {
        name: trimmedName,
        slug: trimmedSlug,
        description: trimmedDesc ? trimmedDesc : null,
        isActive: categoryIsActive,
      };

      if (editingCategory) {
        await updateAdminCategory(editingCategory.id, payload);
        setNotice(`Kategori "${trimmedName}" berhasil diperbarui.`);
      } else {
        await createAdminCategory(payload);
        setNotice(`Kategori "${trimmedName}" berhasil ditambahkan.`);
      }

      setCategoryModalOpen(false);
      reload(Boolean(categoriesData));
    } catch (err) {
      setCategoryFormError(
        err instanceof Error ? err.message : "Gagal menyimpan kategori bunga.",
      );
    } finally {
      setCategorySaving(false);
    }
  };

  const handleReactivateCoupon = async (coupon: AdminCouponItem) => {
    if (reactivatingCouponId) return;
    setReactivatingCouponId(coupon.id);
    setNotice(null);
    setError(null);
    try {
      await updateAdminCoupon(coupon.id, { isActive: true });
      setNotice(`Kupon "${coupon.code}" berhasil diaktifkan kembali.`);
      const currentCount = couponsData?.coupons.length ?? 0;
      if (couponStatus === "INACTIVE" && currentCount === 1 && page > 1) {
        setCouponsData(null);
        setLoading(true);
        setPage(page - 1);
      } else {
        reload(Boolean(couponsData));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengaktifkan kembali kupon.",
      );
    } finally {
      setReactivatingCouponId(null);
    }
  };

  const confirmDeleteCoupon = async () => {
    if (!deletingCoupon || deletingBusy) return;
    setDeletingBusy(true);
    setDeleteError(null);
    setNotice(null);
    try {
      const targetCoupon = deletingCoupon;
      const res = await deleteAdminCoupon(targetCoupon.id);
      setNotice(res.message);
      setDeletingCoupon(null);
      const currentCount = couponsData?.coupons.length ?? 0;
      const removedFromCurrentList =
        getCouponUsageCount(targetCoupon) === 0 ||
        couponStatus === "ACTIVE" ||
        couponStatus === "EXPIRED";
      if (removedFromCurrentList && currentCount === 1 && page > 1) {
        setCouponsData(null);
        setLoading(true);
        setError(null);
        setPage(page - 1);
      } else {
        reload(Boolean(couponsData));
      }
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Gagal memproses kupon.",
      );
    } finally {
      setDeletingBusy(false);
    }
  };

  const confirmDeleteOrDeactivateCategory = async (deactivateOnly: boolean) => {
    if (!deletingCategory || deletingBusy) return;
    setDeletingBusy(true);
    setDeleteError(null);
    setNotice(null);
    try {
      const targetCategory = deletingCategory;
      if (deactivateOnly) {
        await updateAdminCategory(targetCategory.id, {
          isActive: !targetCategory.isActive,
        });
        setNotice(
          `Kategori "${targetCategory.name}" berhasil ${
            targetCategory.isActive ? "dinonaktifkan" : "diaktifkan kembali"
          }.`,
        );
      } else {
        await deleteAdminCategory(targetCategory.id);
        setNotice(`Kategori "${targetCategory.name}" berhasil dihapus.`);
      }
      setDeletingCategory(null);
      const currentCount = categoriesData?.items.length ?? 0;
      const removedFromCurrentList =
        !deactivateOnly ||
        (categoryFilterId === "ACTIVE" && targetCategory.isActive) ||
        (categoryFilterId === "INACTIVE" && !targetCategory.isActive);
      if (removedFromCurrentList && currentCount === 1 && page > 1) {
        setCategoriesData(null);
        setLoading(true);
        setError(null);
        setPage(page - 1);
      } else {
        reload(Boolean(categoriesData));
      }
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Gagal memproses kategori.",
      );
    } finally {
      setDeletingBusy(false);
    }
  };

  const activeData = activeTab === "COUPONS" ? couponsData : categoriesData;
  const activePagination = activeData?.pagination;

  const isEditingUsedCoupon =
    editingCoupon !== null && getCouponUsageCount(editingCoupon) > 0;

  return (
    <div className="space-y-6">
      {/* Header Editorial Gelap */}
      <header className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-4 py-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-7">
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Kupon &amp; Kategori
        </h1>

        <div className="flex flex-col gap-2.5 min-[380px]:flex-row min-[380px]:flex-wrap min-[380px]:items-center">
          <button
            type="button"
            onClick={() => reload(Boolean(activeData))}
            disabled={loading || refreshing}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 min-[380px]:w-auto"
          >
            {(loading || refreshing) && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>{refreshing ? "Memuat Ulang..." : "Muat Ulang"}</span>
          </button>
          <button
            type="button"
            onClick={
              activeTab === "COUPONS"
                ? openCreateCouponModal
                : openCreateCategoryModal
            }
            className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 min-[380px]:w-auto"
          >
            {activeTab === "COUPONS" ? "Tambah Kupon" : "Tambah Kategori"}
          </button>
        </div>
      </header>

      {/* Notice Sukses Operasi */}
      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-success/25 bg-success/10 px-4 py-3 text-sm font-medium text-success"
        >
          <span className="min-w-0 break-words">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 text-xs font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Panel Kontrol Tab, Search, & Filter */}
      <section
        aria-label="Kontrol pencarian dan filter kupon atau kategori"
        className="surface-panel space-y-4 p-4 sm:p-6"
      >
        <TabNavigation
          tabs={[
            { id: "COUPONS", label: "Kupon" },
            { id: "CATEGORIES", label: "Kategori" },
          ]}
          activeTab={activeTab}
          onChange={(nextTabId) => {
            const nextTab = nextTabId === "CATEGORIES" ? "CATEGORIES" : "COUPONS";
            if (nextTab === activeTab) return;
            setCouponsData(null);
            setCategoriesData(null);
            setLoading(true);
            setRefreshing(false);
            setError(null);
            setNotice(null);
            setActiveTab(nextTab);
            setCouponStatus("ALL");
            setCouponTypeFilter("ALL");
            setCategoryFilterId("ALL");
            setQuery("");
            setSearch("");
            setPage(1);
          }}
        />

        <div className="space-y-3">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={
              activeTab === "COUPONS"
                ? "Cari kode atau nama kupon..."
                : "Cari nama atau slug kategori..."
            }
          />
          {activeTab === "COUPONS" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">
                  Status:
                </span>
                <FilterBar
                  filters={couponStatusFilters}
                  activeFilter={couponStatus}
                  onChange={(nextStatus) => {
                    const next = nextStatus as CouponStatusFilter;
                    if (next === couponStatus && page === 1) return;
                    setCouponsData(null);
                    setLoading(true);
                    setCouponStatus(next);
                    setPage(1);
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <span className="text-xs font-semibold text-muted-foreground">
                  Tipe:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {couponTypeFilters.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={couponTypeFilter === item.id}
                      onClick={() => {
                        if (item.id === couponTypeFilter && page === 1) return;
                        setCouponsData(null);
                        setLoading(true);
                        setCouponTypeFilter(item.id);
                        setPage(1);
                      }}
                      className={`min-h-9 rounded-sm px-3 py-1 text-xs font-medium transition-colors sm:min-h-8 ${
                        couponTypeFilter === item.id
                          ? "bg-primary font-semibold text-primary-foreground"
                          : "border border-border bg-surface-container-low text-muted-foreground hover:bg-surface-container hover:text-foreground"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <FilterBar
              filters={categoryFilters}
              activeFilter={categoryFilterId}
              onChange={(nextFilter) => {
                if (nextFilter === categoryFilterId && page === 1) return;
                setCategoriesData(null);
                setLoading(true);
                setCategoryFilterId(nextFilter);
                setPage(1);
              }}
            />
          )}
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

      {/* Area Konten */}
      {loading && !activeData ? (
        <div className="surface-panel py-14">
          <LoadingSpinner
            message={
              activeTab === "COUPONS"
                ? "Memuat daftar kupon..."
                : "Memuat daftar kategori..."
            }
          />
        </div>
      ) : error && !activeData ? (
        <ErrorState error={error} onRetry={() => reload(false)} />
      ) : activeTab === "COUPONS" ? (
        !couponsData || couponsData.coupons.length === 0 ? (
          <EmptyState
            title="Belum ada kupon yang sesuai"
            description="Ubah filter pencarian atau tambahkan kupon baru dari tombol di atas."
          />
        ) : (
          <section className="space-y-4">
            {/* Tabel Desktop Kupon */}
            <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel daftar kupon promosi"
                className="overflow-x-auto overscroll-x-contain"
              >
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-border bg-surface-container-low text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-4 py-3.5">
                        Kupon
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Potongan
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Pemakaian
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Berlaku
                      </th>
                      <th scope="col" className="px-4 py-3.5">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3.5 text-right">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-surface">
                    {couponsData.coupons.map((coupon) => {
                      const usageTotal = getCouponUsageCount(coupon);
                      const isExpired =
                        new Date(coupon.validUntil) < new Date();
                      return (
                        <tr
                          key={coupon.id}
                          className="transition-colors hover:bg-surface-dim"
                        >
                          <td className="px-4 py-3.5 align-top">
                            <div className="inline-flex items-center gap-1.5 break-all rounded-xs bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-bold text-primary">
                              {coupon.code}
                            </div>
                            <div className="mt-1 break-words font-medium text-foreground">
                              {coupon.name}
                            </div>
                            {coupon.description && (
                              <div className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                                {coupon.description}
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 align-top">
                            {coupon.type === "FREE_SHIPPING" ? (
                              <>
                                <div className="font-semibold text-foreground">
                                  Gratis Ongkir
                                </div>
                                {getFreeShippingCap(coupon) !== null && (
                                  <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                                    Maks.{" "}
                                    {formatRupiah(
                                      getFreeShippingCap(coupon) ?? 0,
                                    )}
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                <div className="font-semibold tabular-nums text-foreground">
                                  {coupon.type === "PERCENTAGE"
                                    ? `${coupon.value}%`
                                    : formatRupiah(coupon.value)}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {couponTypeLabels[coupon.type]}
                                </div>
                                {coupon.type === "PERCENTAGE" &&
                                  coupon.maxDiscount !== null &&
                                  coupon.maxDiscount > 0 && (
                                    <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                                      Maks. {formatRupiah(coupon.maxDiscount)}
                                    </div>
                                  )}
                              </>
                            )}
                            {coupon.minPurchase !== null && (
                              <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                                Min. {formatRupiah(coupon.minPurchase)}
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 align-top">
                            <div className="font-semibold tabular-nums text-foreground">
                              {usageTotal}
                              {coupon.usageLimit !== null
                                ? ` / ${coupon.usageLimit}`
                                : " / ∞"}
                            </div>
                            <div className="text-xs tabular-nums text-muted-foreground">
                              Maks {coupon.usagePerUser}x / user
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 align-top text-xs text-muted-foreground">
                            <div>
                              Mulai:{" "}
                              <time
                                dateTime={coupon.validFrom}
                                className="tabular-nums"
                              >
                                {formatDateTime(coupon.validFrom)}
                              </time>
                            </div>
                            <div>
                              Selesai:{" "}
                              <time
                                dateTime={coupon.validUntil}
                                className="tabular-nums"
                              >
                                {formatDateTime(coupon.validUntil)}
                              </time>
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 align-top">
                            {!coupon.isActive ? (
                              <span className="inline-flex rounded-full border border-error/25 bg-error/10 px-2.5 py-0.5 text-xs font-medium text-error">
                                Nonaktif
                              </span>
                            ) : isExpired ? (
                              <span className="inline-flex rounded-full border border-warning/25 bg-warning/10 px-2.5 py-0.5 text-xs font-medium text-warning">
                                Kedaluwarsa
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full border border-success/25 bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success">
                                Aktif
                              </span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditCouponModal(coupon)}
                                className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-surface-container-low px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                              >
                                Ubah
                              </button>
                              {usageTotal > 0 && !coupon.isActive ? (
                                <button
                                  type="button"
                                  disabled={reactivatingCouponId === coupon.id}
                                  onClick={() =>
                                    void handleReactivateCoupon(coupon)
                                  }
                                  className="inline-flex min-h-10 items-center justify-center rounded-sm border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-semibold text-success transition-colors hover:bg-success/15 disabled:opacity-50"
                                >
                                  {reactivatingCouponId === coupon.id
                                    ? "Mengaktifkan..."
                                    : "Aktifkan"}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError(null);
                                    setDeletingCoupon(coupon);
                                  }}
                                  className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-surface-container-low px-3 py-1.5 text-xs font-semibold text-error transition-colors hover:border-error/40 hover:bg-error/10"
                                >
                                  {usageTotal > 0 ? "Arsipkan" : "Hapus"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Kartu Mobile Kupon */}
            <div className="space-y-3 md:hidden">
              {couponsData.coupons.map((coupon) => {
                const usageTotal = getCouponUsageCount(coupon);
                const isExpired = new Date(coupon.validUntil) < new Date();
                return (
                  <article
                    key={coupon.id}
                    className="surface-panel space-y-3 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex max-w-full break-all rounded-xs bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                          {coupon.code}
                        </span>
                        <h3 className="mt-1 break-words font-semibold text-foreground">
                          {coupon.name}
                        </h3>
                      </div>
                      {!coupon.isActive ? (
                        <span className="inline-flex shrink-0 rounded-full border border-error/25 bg-error/10 px-2.5 py-0.5 text-xs font-medium text-error">
                          Nonaktif
                        </span>
                      ) : isExpired ? (
                        <span className="inline-flex shrink-0 rounded-full border border-warning/25 bg-warning/10 px-2.5 py-0.5 text-xs font-medium text-warning">
                          Kedaluwarsa
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 rounded-full border border-success/25 bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success">
                          Aktif
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        Potongan:{" "}
                        <strong className="tabular-nums text-foreground">
                          {coupon.type === "FREE_SHIPPING"
                            ? "Gratis Ongkir"
                            : coupon.type === "PERCENTAGE"
                              ? `${coupon.value}%`
                              : formatRupiah(coupon.value)}
                        </strong>
                        {coupon.type === "FREE_SHIPPING" &&
                          getFreeShippingCap(coupon) !== null && (
                            <span className="ml-1 tabular-nums text-muted-foreground">
                              (Maks.{" "}
                              {formatRupiah(getFreeShippingCap(coupon) ?? 0)})
                            </span>
                          )}
                        {coupon.type === "PERCENTAGE" &&
                          coupon.maxDiscount !== null &&
                          coupon.maxDiscount > 0 && (
                            <span className="ml-1 tabular-nums text-muted-foreground">
                              (Maks. {formatRupiah(coupon.maxDiscount)})
                            </span>
                          )}
                      </span>
                      <span className="tabular-nums">
                        Terpakai: {usageTotal}x
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEditCouponModal(coupon)}
                        className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                      >
                        Ubah
                      </button>
                      {usageTotal > 0 && !coupon.isActive ? (
                        <button
                          type="button"
                          disabled={reactivatingCouponId === coupon.id}
                          onClick={() => void handleReactivateCoupon(coupon)}
                          className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-success/30 bg-success/10 px-4 py-2 text-xs font-semibold text-success transition-colors hover:bg-success/15 disabled:opacity-50 min-[360px]:flex-initial"
                        >
                          {reactivatingCouponId === coupon.id
                            ? "Mengaktifkan..."
                            : "Aktifkan"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeletingCoupon(coupon);
                          }}
                          className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-error/30 bg-error/10 px-4 py-2 text-xs font-semibold text-error transition-colors hover:bg-error/15 min-[360px]:flex-initial"
                        >
                          {usageTotal > 0 ? "Arsipkan" : "Hapus"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )
      ) : !categoriesData || categoriesData.items.length === 0 ? (
        <EmptyState
          title="Belum ada kategori yang sesuai"
          description="Ubah kata kunci pencarian atau tambahkan kategori baru dari tombol di atas."
        />
      ) : (
        <section className="space-y-4">
          {/* Tabel Desktop Kategori */}
          <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel daftar kategori bunga"
              className="overflow-x-auto overscroll-x-contain"
            >
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-border bg-surface-container-low text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3.5">
                      Kategori
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Slug
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Produk
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {categoriesData.items.map((cat) => {
                    const productCount = cat._count?.products ?? 0;
                    return (
                      <tr
                        key={cat.id}
                        className="transition-colors hover:bg-surface-dim"
                      >
                        <td className="px-4 py-3.5 align-top">
                          <div className="break-words font-semibold text-foreground">
                            {cat.name}
                          </div>
                          {cat.description && (
                            <div className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                              {cat.description}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span className="inline-flex items-center break-all rounded-xs bg-surface-container px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
                            /{cat.slug}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 align-top font-semibold tabular-nums text-foreground">
                          {productCount} produk
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 align-top">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                              cat.isActive
                                ? "border-success/25 bg-success/10 text-success"
                                : "border-error/25 bg-error/10 text-error"
                            }`}
                          >
                            {cat.isActive ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditCategoryModal(cat)}
                              className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border bg-surface-container-low px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeletingCategory(cat);
                              }}
                              className={`inline-flex min-h-10 items-center justify-center rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                productCount > 0
                                  ? "border-warning/30 bg-warning/10 text-warning hover:bg-warning/20"
                                  : "border-border bg-surface-container-low text-error hover:border-error/40 hover:bg-error/10"
                              }`}
                            >
                              {productCount > 0
                                ? cat.isActive
                                  ? "Nonaktifkan"
                                  : "Aktifkan"
                                : "Hapus"}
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

          {/* Kartu Mobile Kategori */}
          <div className="space-y-3 md:hidden">
            {categoriesData.items.map((cat) => {
              const productCount = cat._count?.products ?? 0;
              return (
                <article key={cat.id} className="surface-panel space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words font-semibold text-foreground">
                        {cat.name}
                      </h3>
                      <p className="break-all font-mono text-xs tabular-nums text-muted-foreground">
                        /{cat.slug} · {productCount} produk
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        cat.isActive
                          ? "border-success/25 bg-success/10 text-success"
                          : "border-error/25 bg-error/10 text-error"
                      }`}
                    >
                      {cat.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditCategoryModal(cat)}
                      className="inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeletingCategory(cat);
                      }}
                      className={`inline-flex min-h-10 flex-1 items-center justify-center rounded-sm border px-4 py-2 text-xs font-semibold transition-colors min-[360px]:flex-initial ${
                        productCount > 0
                          ? "border-warning/30 bg-warning/10 text-warning hover:bg-warning/20"
                          : "border-error/30 bg-error/10 text-error hover:bg-error/15"
                      }`}
                    >
                      {productCount > 0
                        ? cat.isActive
                          ? "Nonaktifkan"
                          : "Aktifkan"
                        : "Hapus"}
                    </button>
                  </div>
                </article>
              );
            })}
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
              if (activeTab === "COUPONS") {
                setCouponsData(null);
              } else {
                setCategoriesData(null);
              }
              setLoading(true);
              setPage(nextPage);
            }}
          />
        </div>
      )}

      {/* Modal Tambah / Edit Kupon */}
      <Modal
        isOpen={couponModalOpen}
        onClose={() => !couponSaving && setCouponModalOpen(false)}
        headerVariant="dark"
        title={
          editingCoupon ? `Edit Kupon ${editingCoupon.code}` : "Tambah Kupon"
        }
        size="md"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={couponSaving}
              onClick={() => setCouponModalOpen(false)}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              form="admin-coupon-form"
              disabled={couponSaving}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
            >
              {couponSaving ? "Menyimpan..." : "Simpan Kupon"}
            </button>
          </div>
        }
      >
        <form
          id="admin-coupon-form"
          onSubmit={handleSaveCoupon}
          className="space-y-4"
        >
          {couponFormError && (
            <div
              role="alert"
              className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
            >
              {couponFormError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="coupon-code"
                className="block text-sm font-medium text-foreground"
              >
                Kode Kupon{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="coupon-code"
                type="text"
                required
                maxLength={20}
                disabled={isEditingUsedCoupon}
                value={couponCode}
                onChange={(e) =>
                  setCouponCode(
                    e.target.value.replace(/\s+/g, "").toUpperCase(),
                  )
                }
                placeholder="BUNGA20"
                className="input-field mt-1.5 w-full font-mono uppercase disabled:opacity-60"
              />
              {isEditingUsedCoupon && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Kode terkunci karena kupon sudah pernah dipakai pelanggan.
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label
                htmlFor="coupon-name"
                className="block text-sm font-medium text-foreground"
              >
                Nama Promosi{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="coupon-name"
                type="text"
                required
                maxLength={100}
                value={couponName}
                onChange={(e) => setCouponName(e.target.value)}
                placeholder="Promo Musim Mawar"
                className="input-field mt-1.5 w-full"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="coupon-desc"
              className="block text-sm font-medium text-foreground"
            >
              Deskripsi{" "}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </label>
            <textarea
              id="coupon-desc"
              rows={2}
              maxLength={500}
              value={couponDesc}
              onChange={(e) => setCouponDesc(e.target.value)}
              placeholder="Syarat dan keterangan promo untuk pelanggan"
              className="input-field mt-1.5 w-full"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="coupon-type"
                className="block text-sm font-medium text-foreground"
              >
                Tipe Diskon{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <select
                id="coupon-type"
                value={couponType}
                onChange={(e) =>
                  handleCouponTypeChange(e.target.value as AdminCouponType)
                }
                className="input-field mt-1.5 w-full"
              >
                <option value="PERCENTAGE">Persentase (%)</option>
                <option value="FIXED">Potongan Tetap (Rp)</option>
                <option value="FREE_SHIPPING">Gratis Ongkir</option>
              </select>
            </div>

            {couponType === "FREE_SHIPPING" ? (
              <div className="min-w-0">
                <label
                  htmlFor="coupon-max-discount"
                  className="block text-sm font-medium text-foreground"
                >
                  Batas Maksimal Ongkir
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                    Rp
                  </span>
                  <input
                    id="coupon-max-discount"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={couponMaxDiscount}
                    onChange={(e) => setCouponMaxDiscount(e.target.value)}
                    placeholder="Gratis ongkir penuh"
                    className="input-field w-full pl-10 tabular-nums"
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Opsional, kosongkan untuk gratis ongkir penuh.
                </p>
              </div>
            ) : (
              <div className="min-w-0">
                <label
                  htmlFor="coupon-value"
                  className="block text-sm font-medium text-foreground"
                >
                  {couponType === "PERCENTAGE"
                    ? "Persentase Potongan"
                    : "Nominal Potongan"}{" "}
                  <span className="text-error" aria-hidden="true">
                    *
                  </span>
                </label>
                <div className="relative mt-1.5">
                  {couponType !== "PERCENTAGE" && (
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                      Rp
                    </span>
                  )}
                  <input
                    id="coupon-value"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={couponType === "PERCENTAGE" ? 100 : undefined}
                    required
                    value={couponValue}
                    onChange={(e) => setCouponValue(e.target.value)}
                    className={`input-field w-full tabular-nums ${
                      couponType === "PERCENTAGE" ? "pr-10" : "pl-10"
                    }`}
                  />
                  {couponType === "PERCENTAGE" && (
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                      %
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div
            className={`grid grid-cols-1 gap-4 ${
              couponType === "PERCENTAGE" ? "sm:grid-cols-2" : ""
            }`}
          >
            <div className="min-w-0">
              <label
                htmlFor="coupon-min-purchase"
                className="block text-sm font-medium text-foreground"
              >
                Minimal Belanja
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                  Rp
                </span>
                <input
                  id="coupon-min-purchase"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={couponMinPurchase}
                  onChange={(e) => setCouponMinPurchase(e.target.value)}
                  placeholder="Tanpa minimal"
                  className="input-field w-full pl-10 tabular-nums"
                />
              </div>
            </div>

            {couponType === "PERCENTAGE" && (
              <div className="min-w-0">
                <label
                  htmlFor="coupon-max-discount"
                  className="block text-sm font-medium text-foreground"
                >
                  Maksimal Potongan
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                    Rp
                  </span>
                  <input
                    id="coupon-max-discount"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={couponMaxDiscount}
                    onChange={(e) => setCouponMaxDiscount(e.target.value)}
                    placeholder="Tanpa batas"
                    className="input-field w-full pl-10 tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="coupon-usage-limit"
                className="block text-sm font-medium text-foreground"
              >
                Kuota Global
              </label>
              <input
                id="coupon-usage-limit"
                type="number"
                inputMode="numeric"
                min={1}
                value={couponUsageLimit}
                onChange={(e) => setCouponUsageLimit(e.target.value)}
                placeholder="Tak terbatas"
                className="input-field mt-1.5 w-full tabular-nums"
              />
              {editingCoupon && (
                <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                  Saat ini terpakai: {getCouponUsageCount(editingCoupon)}x
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label
                htmlFor="coupon-usage-per-user"
                className="block text-sm font-medium text-foreground"
              >
                Kuota per Pengguna{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="coupon-usage-per-user"
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={couponUsagePerUser}
                onChange={(e) => setCouponUsagePerUser(e.target.value)}
                className="input-field mt-1.5 w-full tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="coupon-valid-from"
                className="block text-sm font-medium text-foreground"
              >
                Berlaku Mulai{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="coupon-valid-from"
                type="datetime-local"
                required
                value={couponValidFrom}
                onChange={(e) => setCouponValidFrom(e.target.value)}
                className="input-field mt-1.5 min-w-0 w-full max-w-full tabular-nums"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="coupon-valid-until"
                className="block text-sm font-medium text-foreground"
              >
                Berlaku Hingga{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="coupon-valid-until"
                type="datetime-local"
                required
                value={couponValidUntil}
                onChange={(e) => setCouponValidUntil(e.target.value)}
                className="input-field mt-1.5 min-w-0 w-full max-w-full tabular-nums"
              />
            </div>
          </div>

          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 pt-1 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={couponIsActive}
              onChange={(e) => setCouponIsActive(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-border accent-primary"
            />
            <span>Aktifkan kupon</span>
          </label>
        </form>
      </Modal>

      {/* Modal Tambah / Edit Kategori */}
      <Modal
        isOpen={categoryModalOpen}
        onClose={() => !categorySaving && setCategoryModalOpen(false)}
        headerVariant="dark"
        title={
          editingCategory
            ? `Edit Kategori ${editingCategory.name}`
            : "Tambah Kategori"
        }
        size="md"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={categorySaving}
              onClick={() => setCategoryModalOpen(false)}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              form="admin-category-form"
              disabled={categorySaving}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
            >
              {categorySaving ? "Menyimpan..." : "Simpan Kategori"}
            </button>
          </div>
        }
      >
        <form
          id="admin-category-form"
          onSubmit={handleSaveCategory}
          className="space-y-4"
        >
          {categoryFormError && (
            <div
              role="alert"
              className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
            >
              {categoryFormError}
            </div>
          )}

          <div>
            <label
              htmlFor="cat-name"
              className="block text-sm font-medium text-foreground"
            >
              Nama Kategori{" "}
              <span className="text-error" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="cat-name"
              type="text"
              required
              maxLength={50}
              value={categoryName}
              onChange={(e) => {
                const val = e.target.value;
                setCategoryName(val);
                if (!slugTouched) {
                  setCategorySlug(slugifyName(val));
                }
              }}
              placeholder="Buket Wisuda"
              className="input-field mt-1.5 w-full"
            />
          </div>

          <div>
            <label
              htmlFor="cat-slug"
              className="block text-sm font-medium text-foreground"
            >
              Slug URL{" "}
              <span className="text-error" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="cat-slug"
              type="text"
              required
              maxLength={50}
              value={categorySlug}
              onChange={(e) => {
                setSlugTouched(true);
                setCategorySlug(e.target.value.toLowerCase());
              }}
              placeholder="buket-wisuda"
              className="input-field mt-1.5 w-full font-mono"
            />
          </div>

          <div>
            <label
              htmlFor="cat-desc"
              className="block text-sm font-medium text-foreground"
            >
              Deskripsi{" "}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </label>
            <textarea
              id="cat-desc"
              rows={2}
              maxLength={500}
              value={categoryDesc}
              onChange={(e) => setCategoryDesc(e.target.value)}
              placeholder="Deskripsi singkat kategori bunga"
              className="input-field mt-1.5 w-full"
            />
          </div>

          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 pt-1 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={categoryIsActive}
              onChange={(e) => setCategoryIsActive(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-border accent-primary"
            />
            <span>Aktifkan kategori</span>
          </label>
        </form>
      </Modal>

      {/* Modal Konfirmasi Hapus / Arsipkan Kupon */}
      <Modal
        isOpen={deletingCoupon !== null}
        onClose={() => !deletingBusy && setDeletingCoupon(null)}
        headerVariant="light"
        size="sm"
        title={
          deletingCoupon && getCouponUsageCount(deletingCoupon) > 0
            ? `Arsipkan Kupon ${deletingCoupon.code}?`
            : `Hapus Kupon ${deletingCoupon?.code}?`
        }
        footer={
          deletingCoupon ? (
            <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingCoupon(null)}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void confirmDeleteCoupon()}
                className={`inline-flex min-h-10 w-full items-center justify-center rounded-sm px-5 py-2 text-sm font-semibold transition-colors disabled:opacity-50 sm:w-auto ${
                  getCouponUsageCount(deletingCoupon) > 0
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "bg-error text-error-foreground hover:bg-error/90"
                }`}
              >
                {deletingBusy
                  ? "Memproses..."
                  : getCouponUsageCount(deletingCoupon) > 0
                    ? "Arsipkan"
                    : "Hapus"}
              </button>
            </div>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {deletingCoupon && getCouponUsageCount(deletingCoupon) > 0
              ? `Kupon sudah dipakai ${getCouponUsageCount(deletingCoupon)}x sehingga akan dinonaktifkan agar riwayat pesanan tetap utuh.`
              : "Kupon belum pernah dipakai dan akan dihapus permanen."}
          </p>

          {deleteError && (
            <div
              role="alert"
              className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
            >
              {deleteError}
            </div>
          )}
        </div>
      </Modal>

      {/* Modal Konfirmasi Hapus / Nonaktifkan Kategori */}
      <Modal
        isOpen={deletingCategory !== null}
        onClose={() => !deletingBusy && setDeletingCategory(null)}
        headerVariant="light"
        size="sm"
        title={
          deletingCategory && (deletingCategory._count?.products ?? 0) > 0
            ? `${deletingCategory.isActive ? "Nonaktifkan" : "Aktifkan"} Kategori "${deletingCategory.name}"?`
            : `Hapus Kategori "${deletingCategory?.name}"?`
        }
        footer={
          deletingCategory ? (
            <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingCategory(null)}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() =>
                  void confirmDeleteOrDeactivateCategory(
                    (deletingCategory._count?.products ?? 0) > 0,
                  )
                }
                className={`inline-flex min-h-10 w-full items-center justify-center rounded-sm px-5 py-2 text-sm font-semibold transition-colors disabled:opacity-50 sm:w-auto ${
                  (deletingCategory._count?.products ?? 0) > 0
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "bg-error text-error-foreground hover:bg-error/90"
                }`}
              >
                {deletingBusy
                  ? "Memproses..."
                  : (deletingCategory._count?.products ?? 0) > 0
                    ? deletingCategory.isActive
                      ? "Nonaktifkan"
                      : "Aktifkan"
                    : "Hapus"}
              </button>
            </div>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {deletingCategory && (deletingCategory._count?.products ?? 0) > 0
              ? `Kategori masih dipakai ${deletingCategory._count?.products} produk; ubah status aktifnya sebagai ganti hapus.`
              : "Kategori tidak memiliki produk terkait dan akan dihapus permanen."}
          </p>

          {deleteError && (
            <div
              role="alert"
              className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
            >
              {deleteError}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

export default function AdminCouponsAndCategoriesPage() {
  return (
    <Suspense
      fallback={
        <div className="surface-panel py-14">
          <LoadingSpinner message="Memuat daftar kupon..." />
        </div>
      }
    >
      <AdminCouponsAndCategoriesContent />
    </Suspense>
  );
}
