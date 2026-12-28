"use client";

import Modal from "@/components/forms/Modal";
import { FilterBar } from "@/components/ui";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import Pagination from "@/components/ui/Pagination";
import SearchInput from "@/components/ui/SearchInput";
import {
  fetchAdminUsers,
  updateAdminUserStatus,
  type AdminUserItem,
  type AdminUserRole,
  type AdminUserStatusReason,
  type AdminUsersPage,
} from "@/lib/api/admin";
import { formatDate } from "@/lib/utils/formatters";
import { maskEmail } from "@/lib/utils/masking";
import { Loader2 } from "lucide-react";
import { useSession } from "next-auth/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

const roleFilters = [
  { id: "ALL", label: "Semua" },
  { id: "CUSTOMER", label: "Pelanggan" },
  { id: "FLORIST", label: "Florist" },
  { id: "SUPPLIER", label: "Supplier" },
  { id: "ADMIN", label: "Admin" },
];

type AccountStatusFilter = "ALL" | "active" | "inactive";

const accountStatusFilters: Array<{ id: AccountStatusFilter; label: string }> = [
  { id: "ALL", label: "Semua" },
  { id: "active", label: "Aktif" },
  { id: "inactive", label: "Nonaktif" },
];

const validRoleIds = new Set(roleFilters.map((item) => item.id));

function parsePositivePage(raw: string | null): number {
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : 1;
}

const roleLabels: Record<AdminUserRole, string> = {
  ADMIN: "Admin",
  CUSTOMER: "Pelanggan",
  FLORIST: "Florist",
  SUPPLIER: "Supplier",
};

const deactivateReasons: Array<{ code: AdminUserStatusReason; label: string }> =
  [
    { code: "POLICY_VIOLATION", label: "Pelanggaran kebijakan" },
    { code: "USER_REQUEST", label: "Permintaan pengguna" },
  ];

const reactivateReasons: Array<{ code: AdminUserStatusReason; label: string }> =
  [
    { code: "ACCOUNT_RECOVERY", label: "Pemulihan akun" },
    { code: "USER_REQUEST", label: "Permintaan pengguna" },
  ];

function getDefaultReason(isActive: boolean): AdminUserStatusReason {
  return isActive ? "POLICY_VIOLATION" : "ACCOUNT_RECOVERY";
}

function AdminUsersContent() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialSearch = searchParams.get("search")?.trim() ?? "";
  const [query, setQuery] = useState(() => initialSearch);
  const [search, setSearch] = useState(() => initialSearch);
  const [role, setRole] = useState(() => {
    const rawRole = searchParams.get("role")?.trim().toUpperCase();
    return rawRole && validRoleIds.has(rawRole) ? rawRole : "ALL";
  });
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>(() => {
    const rawStatus = searchParams.get("status")?.trim().toLowerCase();
    if (rawStatus === "active" || rawStatus === "inactive") return rawStatus;
    return "ALL";
  });
  const [page, setPage] = useState(() =>
    parsePositivePage(searchParams.get("page")),
  );
  const [data, setData] = useState<AdminUsersPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selected, setSelected] = useState<AdminUserItem | null>(null);
  const [reason, setReason] = useState<AdminUserStatusReason | "">("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const currentUserId = (session?.user as { id?: string } | undefined)?.id;

  // Sinkronisasi state filter ke URL query string
  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (role !== "ALL") nextParams.set("role", role);
    if (statusFilter !== "ALL") nextParams.set("status", statusFilter);
    if (search) nextParams.set("search", search);
    if (page > 1) nextParams.set("page", String(page));

    const nextQuery = nextParams.toString();
    if (nextQuery !== searchParams.toString()) {
      const nextUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
      router.replace(nextUrl, { scroll: false });
    }
  }, [role, statusFilter, search, page, pathname, router, searchParams]);

  useEffect(() => {
    if (query.trim() === search) return;
    const timer = window.setTimeout(() => {
      setData(null);
      setLoading(true);
      setSearch(query.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, search]);

  const reload = useCallback((silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setRefreshKey((key) => key + 1);
  }, []);

  useEffect(() => {
    if (query.trim() !== search) return;
    const controller = new AbortController();
    void Promise.resolve().then(async () => {
      try {
        const result = await fetchAdminUsers(
          {
            page,
            role: role === "ALL" ? undefined : (role as AdminUserRole),
            isActive:
              statusFilter === "active"
                ? true
                : statusFilter === "inactive"
                  ? false
                  : undefined,
            search,
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          const safeTotalPages = Math.max(1, result.pagination.totalPages);
          if (result.pagination.total > 0 && page > safeTotalPages) {
            setPage(safeTotalPages);
            return;
          }
          setData(result);
          setError(null);
          setLoading(false);
          setRefreshing(false);
        }
      } catch (err) {
        if (
          !controller.signal.aborted &&
          !(err instanceof Error && err.name === "AbortError")
        ) {
          setError(
            err instanceof Error ? err.message : "Gagal memuat pengguna",
          );
          setLoading(false);
          setRefreshing(false);
        }
      }
    });
    return () => controller.abort();
  }, [page, role, statusFilter, search, query, refreshKey]);

  async function confirmStatusChange(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || !reason || saving) return;
    setSaving(true);
    setActionError(null);
    setNotice(null);
    try {
      await updateAdminUserStatus(selected.id, !selected.isActive, reason);
      const updatedName = selected.name;
      setSelected(null);
      setReason("");
      setNotice(`Status akun ${updatedName} berhasil diperbarui.`);
      reload(true);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal mengubah status akun",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Editorial Gelap */}
      <header className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-4 py-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-7">
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Manajemen Pengguna
        </h1>

        <button
          type="button"
          onClick={() => reload(Boolean(data))}
          disabled={loading || refreshing}
          className="inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 min-[380px]:w-auto sm:self-auto"
        >
          {refreshing && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>{refreshing ? "Menyegarkan..." : "Segarkan"}</span>
        </button>
      </header>

      {/* Panel Pencarian & Filter */}
      <section
        aria-label="Pencarian dan filter pengguna"
        className="surface-panel space-y-4 p-4 sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Cari nama atau email pengguna..."
            />
          </div>
        </div>
        <FilterBar
          filters={roleFilters}
          activeFilter={role}
          onChange={(nextRole) => {
            if (nextRole === role && page === 1) return;
            setData(null);
            setRole(nextRole);
            setPage(1);
            setLoading(true);
          }}
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
          <span className="text-xs font-semibold text-muted-foreground">
            Status:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {accountStatusFilters.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={statusFilter === item.id}
                onClick={() => {
                  if (item.id === statusFilter) return;
                  setData(null);
                  setStatusFilter(item.id);
                  setPage(1);
                  setLoading(true);
                }}
                className={`min-h-9 rounded-sm px-3 py-1 text-xs font-medium transition-colors sm:min-h-8 ${
                  statusFilter === item.id
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "border border-border bg-surface-container-low text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-success/25 bg-success/10 px-4 py-3 text-sm text-success"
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

      {error && data && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-error/30 bg-error/5 px-4 py-3 text-sm text-error"
        >
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            className="shrink-0 text-xs font-semibold underline"
            onClick={() => reload(true)}
          >
            Coba Lagi
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="surface-panel py-14">
          <LoadingSpinner message="Memuat daftar pengguna..." />
        </div>
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => reload(false)} />
      ) : (
        data && (
          <>
            {data.users.length === 0 ? (
              <EmptyState
                title="Tidak ada akun yang sesuai"
                description="Ubah kata kunci pencarian, filter peran, atau status akun."
              />
            ) : (
              <section className="space-y-3">
                <p className="text-xs text-muted-foreground tabular-nums">
                  {data.users.length} dari{" "}
                  <strong className="font-semibold text-foreground">
                    {data.pagination.total.toLocaleString("id-ID")}
                  </strong>{" "}
                  akun
                </p>

                {/* Tabel Desktop */}
                <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label="Tabel daftar pengguna platform"
                    className="overflow-x-auto overscroll-x-contain"
                  >
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead className="border-b border-border bg-surface-container-low text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th scope="col" className="px-5 py-3.5">
                            Pengguna
                          </th>
                          <th scope="col" className="px-5 py-3.5">
                            Peran
                          </th>
                          <th scope="col" className="px-5 py-3.5">
                            Status
                          </th>
                          <th scope="col" className="px-5 py-3.5">
                            Terdaftar
                          </th>
                          <th scope="col" className="px-5 py-3.5 text-right">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-surface">
                        {data.users.map((user) => (
                          <tr
                            key={user.id}
                            className="transition-colors hover:bg-surface-dim"
                          >
                            <td className="px-5 py-4 align-middle">
                              <p className="break-words font-semibold text-foreground">
                                {user.name}
                              </p>
                              <p className="break-all text-xs text-muted-foreground">
                                {maskEmail(user.email)}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 align-middle text-foreground">
                              {roleLabels[user.role]}
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 align-middle">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                                  user.isActive
                                    ? "border-success/25 bg-success/10 text-success"
                                    : "border-error/25 bg-error/10 text-error"
                                }`}
                              >
                                {user.isActive ? "Aktif" : "Nonaktif"}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 align-middle text-xs text-muted-foreground">
                              <time
                                dateTime={user.createdAt}
                                className="tabular-nums"
                              >
                                {formatDate(user.createdAt)}
                              </time>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-right align-middle">
                              {user.role === "ADMIN" ||
                              user.id === currentUserId ? (
                                <span className="text-xs text-muted-foreground">
                                  Dilindungi
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={saving}
                                  className="inline-flex min-h-10 items-center rounded-sm border border-border bg-surface-container-low px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
                                  onClick={() => {
                                    setSelected(user);
                                    setReason(getDefaultReason(user.isActive));
                                    setActionError(null);
                                  }}
                                >
                                  {user.isActive ? "Nonaktifkan" : "Aktifkan"}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Kartu Mobile */}
                <div className="space-y-3 md:hidden">
                  {data.users.map((user) => (
                    <article
                      key={user.id}
                      className="surface-panel space-y-3 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="break-words font-semibold text-foreground">
                            {user.name}
                          </p>
                          <p className="break-all text-xs text-muted-foreground">
                            {maskEmail(user.email)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            user.isActive
                              ? "border-success/25 bg-success/10 text-success"
                              : "border-error/25 bg-error/10 text-error"
                          }`}
                        >
                          {user.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {roleLabels[user.role]}
                        </span>
                        <time
                          dateTime={user.createdAt}
                          className="tabular-nums"
                        >
                          {formatDate(user.createdAt)}
                        </time>
                      </div>

                      {user.role === "ADMIN" || user.id === currentUserId ? (
                        <p className="rounded-sm border border-border bg-surface-container-low px-3 py-2 text-center text-xs font-medium text-muted-foreground">
                          Dilindungi
                        </p>
                      ) : (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setSelected(user);
                            setReason(getDefaultReason(user.isActive));
                            setActionError(null);
                          }}
                          className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
                        >
                          {user.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            )}

            <Pagination
              variant="compact"
              ariaLabel="Halaman pengguna"
              currentPage={data.pagination.page}
              totalPages={Math.max(1, data.pagination.totalPages)}
              disabled={loading || refreshing}
              onPageChange={(nextPage) => {
                if (nextPage === page) return;
                setData(null);
                setPage(nextPage);
                setLoading(true);
              }}
            />
          </>
        )
      )}

      {/* Modal Ubah Status Akun Pengguna */}
      <Modal
        isOpen={selected !== null}
        onClose={() => {
          if (!saving) {
            setSelected(null);
            setReason("");
            setActionError(null);
          }
        }}
        headerVariant="dark"
        title={
          selected?.isActive ? "Nonaktifkan Akun?" : "Aktifkan Akun?"
        }
        subtitle={
          selected ? `${selected.name} · ${roleLabels[selected.role]}` : undefined
        }
        size="sm"
        footer={
          selected ? (
            <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setSelected(null);
                  setReason("");
                  setActionError(null);
                }}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
              >
                Batal
              </button>
              <button
                type="submit"
                form="admin-user-status-form"
                disabled={!reason || saving}
                className={`inline-flex min-h-10 w-full items-center justify-center rounded-sm px-5 py-2 text-sm font-semibold transition-colors disabled:opacity-50 sm:w-auto ${
                  selected.isActive
                    ? "bg-error text-error-foreground hover:bg-error/90"
                    : "bg-primary text-primary-foreground hover:bg-primary/90"
                }`}
              >
                {saving ? "Menyimpan..." : "Konfirmasi"}
              </button>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <form
            id="admin-user-status-form"
            onSubmit={confirmStatusChange}
            className="space-y-4"
          >
            <p className="rounded-md border border-border bg-surface-container-low p-3 text-xs leading-relaxed text-muted-foreground">
              {selected.isActive
                ? "Akun tidak dapat masuk setelah dinonaktifkan; riwayat transaksi tetap tersimpan."
                : "Akun akan langsung dapat masuk kembali sesuai perannya."}
            </p>

            <div>
              <label
                htmlFor="admin-user-reason"
                className="block text-sm font-medium text-foreground"
              >
                Alasan perubahan{" "}
                <span className="text-error" aria-hidden="true">
                  *
                </span>
              </label>
              <select
                id="admin-user-reason"
                name="reason"
                required
                value={reason}
                onChange={(event) =>
                  setReason(event.target.value as AdminUserStatusReason | "")
                }
                disabled={saving}
                className="input-field mt-1.5"
              >
                {(selected.isActive
                  ? deactivateReasons
                  : reactivateReasons
                ).map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            {actionError && (
              <div
                role="alert"
                className="rounded-md border border-error/30 bg-error/5 p-3.5 text-sm text-error"
              >
                {actionError}
              </div>
            )}
          </form>
        )}
      </Modal>
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <div className="surface-panel py-14">
          <LoadingSpinner message="Memuat daftar pengguna..." />
        </div>
      }
    >
      <AdminUsersContent />
    </Suspense>
  );
}
