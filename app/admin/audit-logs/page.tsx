"use client";

import Modal from "@/components/forms/Modal";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import Pagination from "@/components/ui/Pagination";
import SearchInput from "@/components/ui/SearchInput";
import {
  fetchAdminAuditLogs,
  type AdminAuditAction,
  type AdminAuditLogItem,
  type AdminAuditLogsPage,
} from "@/lib/api/admin";
import { formatDateTime } from "@/lib/utils/formatters";
import { Loader2, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

const actionFilters = [
  { id: "ALL", label: "Semua" },
  { id: "CREATE", label: "Create" },
  { id: "UPDATE", label: "Update" },
  { id: "DELETE", label: "Delete" },
  { id: "READ", label: "Read" },
  { id: "PAYMENT", label: "Payment" },
  { id: "LOGIN", label: "Login" },
  { id: "LOGOUT", label: "Logout" },
  { id: "FAILED_LOGIN", label: "Failed Login" },
  { id: "AUTH_FAILURE", label: "Auth Failure" },
  { id: "NOT_FOUND", label: "Not Found" },
  { id: "RATE_LIMITED", label: "Rate Limited" },
  { id: "SERVER_ERROR", label: "Server Error" },
  { id: "SECURITY_ALERT", label: "Security Alert" },
];

const validActionIds = new Set(actionFilters.map((item) => item.id));

function parsePositivePage(raw: string | null): number {
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : 1;
}

function parseDateInputParam(raw: string | null): string {
  const trimmed = raw?.trim() ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : "";
}

const entityOptions = [
  { id: "ALL", label: "Semua Entitas" },
  { id: "User", label: "User" },
  { id: "Auth", label: "Auth" },
  { id: "Order", label: "Order" },
  { id: "Payment", label: "Payment" },
  { id: "Product", label: "Product" },
  { id: "ProductComponent", label: "Product Component" },
  { id: "ProductReview", label: "Product Review" },
  { id: "FlowerCategory", label: "Category" },
  { id: "Coupon", label: "Coupon" },
  { id: "Stock", label: "Stock" },
  { id: "StockTransaction", label: "Stock Transaction" },
  { id: "HarvestAnnouncement", label: "Harvest Plan" },
  { id: "HarvestPreOrder", label: "Harvest Pre-Order" },
  { id: "Shipment", label: "Shipment" },
  { id: "FloristProfile", label: "Florist Profile" },
  { id: "FloristInventory", label: "Florist Inventory" },
  { id: "RawMaterial", label: "Raw Material" },
  { id: "Address", label: "Address" },
  { id: "Notification", label: "Notification" },
  { id: "Dashboard", label: "Dashboard" },
  { id: "Upload", label: "Upload" },
  { id: "AuditLog", label: "Audit Log" },
  { id: "Endpoint", label: "Endpoint" },
];

const extraEntityLabels: Record<string, string> = {
  Review: "Review",
  Webhook: "Webhook",
};

const entityLabelMap: Record<string, string> = {
  ...Object.fromEntries(
    entityOptions
      .filter((item) => item.id !== "ALL")
      .map((item) => [item.id, item.label]),
  ),
  ...extraEntityLabels,
};

function formatEntityLabel(entity: string): string {
  if (entityLabelMap[entity]) return entityLabelMap[entity];
  return entity
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .trim();
}

const actionBadgeMap: Record<
  AdminAuditAction,
  { label: string; className: string }
> = {
  CREATE: {
    label: "Create",
    className: "border-success/25 bg-success/10 text-success",
  },
  UPDATE: {
    label: "Update",
    className: "border-primary/25 bg-primary/10 text-primary",
  },
  DELETE: {
    label: "Delete",
    className: "border-error/25 bg-error/10 text-error",
  },
  PAYMENT: {
    label: "Payment",
    className: "border-success/25 bg-success/10 text-success",
  },
  LOGIN: {
    label: "Login",
    className: "border-info/25 bg-info/10 text-info",
  },
  LOGOUT: {
    label: "Logout",
    className: "border-border bg-surface-container text-muted-foreground",
  },
  READ: {
    label: "Read",
    className: "border-info/25 bg-info/10 text-info",
  },
  FAILED_LOGIN: {
    label: "Failed Login",
    className: "border-error/25 bg-error/10 text-error",
  },
  AUTH_FAILURE: {
    label: "Auth Failure",
    className: "border-error/25 bg-error/10 text-error",
  },
  RATE_LIMITED: {
    label: "Rate Limited",
    className: "border-warning/25 bg-warning/10 text-warning",
  },
  NOT_FOUND: {
    label: "Not Found",
    className: "border-border bg-surface-container text-muted-foreground",
  },
  SERVER_ERROR: {
    label: "Server Error",
    className: "border-error/25 bg-error/10 text-error",
  },
  SECURITY_ALERT: {
    label: "Security Alert",
    className: "border-error/25 bg-error/10 text-error",
  },
};

function formatActionLabel(action: AdminAuditAction): string {
  return actionBadgeMap[action]?.label ?? action;
}

function renderActionBadge(action: AdminAuditAction) {
  const cfg = actionBadgeMap[action] ?? {
    label: action,
    className: "border-border bg-surface-container text-muted-foreground",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}

function isFailedLog(log: AdminAuditLogItem): boolean {
  return log.isSuccess === false || (log.statusCode ?? 200) >= 400;
}

function summarizePayload(payload: Record<string, unknown> | null): string {
  if (!payload) return "-";
  const entries = Object.entries(payload);
  if (entries.length === 0) return "-";
  return entries
    .slice(0, 3)
    .map(
      ([key, val]) =>
        `${key}: ${
          val === null
            ? "null"
            : Array.isArray(val)
              ? `[${val.length}]`
              : typeof val === "object"
                ? "{...}"
                : String(val)
        }`,
    )
    .join(" · ");
}

function resolveInitialEntity(raw: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) return "ALL";
  const matched = entityOptions.find(
    (item) => item.id.toLowerCase() === trimmed.toLowerCase(),
  );
  return matched ? matched.id : trimmed;
}

function AdminAuditLogsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialSearch = searchParams.get("search")?.trim() ?? "";
  const [actionFilter, setActionFilter] = useState(() => {
    const rawAction = searchParams.get("action")?.trim().toUpperCase();
    return rawAction && validActionIds.has(rawAction) ? rawAction : "ALL";
  });
  const [entityFilter, setEntityFilter] = useState(() =>
    resolveInitialEntity(searchParams.get("entity")),
  );
  const [entityIdFilter, setEntityIdFilter] = useState(
    () => searchParams.get("entityId")?.trim() ?? "",
  );
  const [userIdFilter, setUserIdFilter] = useState(
    () => searchParams.get("userId")?.trim() ?? "",
  );
  const [dateFrom, setDateFrom] = useState(() =>
    parseDateInputParam(searchParams.get("from")),
  );
  const [dateTo, setDateTo] = useState(() =>
    parseDateInputParam(searchParams.get("to")),
  );
  const [query, setQuery] = useState(() => initialSearch);
  const [search, setSearch] = useState(() => initialSearch);
  const [page, setPage] = useState(() =>
    parsePositivePage(searchParams.get("page")),
  );

  const [data, setData] = useState<AdminAuditLogsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(
    null,
  );

  const isDateRangeInvalid =
    Boolean(dateFrom) && Boolean(dateTo) && dateFrom > dateTo;

  // Sinkronisasi state filter ke URL query string
  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (actionFilter !== "ALL") nextParams.set("action", actionFilter);
    if (entityFilter !== "ALL") nextParams.set("entity", entityFilter);
    if (entityIdFilter) nextParams.set("entityId", entityIdFilter);
    if (userIdFilter) nextParams.set("userId", userIdFilter);
    if (dateFrom) nextParams.set("from", dateFrom);
    if (dateTo) nextParams.set("to", dateTo);
    if (search) nextParams.set("search", search);
    if (page > 1) nextParams.set("page", String(page));

    const nextQuery = nextParams.toString();
    if (nextQuery !== searchParams.toString()) {
      const nextUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
      router.replace(nextUrl, { scroll: false });
    }
  }, [
    actionFilter,
    entityFilter,
    entityIdFilter,
    userIdFilter,
    dateFrom,
    dateTo,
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
      setData(null);
      setLoading(true);
      setSearch(query.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, search]);

  const reload = useCallback(
    (silent = false) => {
      if (isDateRangeInvalid) return;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }
      setRefreshKey((prev) => prev + 1);
    },
    [isDateRangeInvalid],
  );

  useEffect(() => {
    if (query.trim() !== search || isDateRangeInvalid) return;
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetchAdminAuditLogs(
            {
              page,
              limit: 20,
              action:
                actionFilter === "ALL"
                  ? undefined
                  : (actionFilter as AdminAuditAction),
              entity: entityFilter === "ALL" ? undefined : entityFilter,
              entityId: entityIdFilter || undefined,
              userId: userIdFilter || undefined,
              from: dateFrom
                ? new Date(`${dateFrom}T00:00:00`).toISOString()
                : undefined,
              to: dateTo
                ? new Date(`${dateTo}T23:59:59.999`).toISOString()
                : undefined,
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
            setData(res);
            setError(null);
            setLoading(false);
            setRefreshing(false);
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
              : "Gagal memuat daftar audit log sistem",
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
    actionFilter,
    entityFilter,
    entityIdFilter,
    userIdFilter,
    dateFrom,
    dateTo,
    isDateRangeInvalid,
    page,
    search,
    query,
    refreshKey,
  ]);

  return (
    <div className="space-y-6">
      {/* Header Editorial Gelap */}
      <header className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-4 py-5 text-white sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-7">
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Audit Log
        </h1>

        <button
          type="button"
          onClick={() => reload(Boolean(data))}
          disabled={loading || refreshing || isDateRangeInvalid}
          className="inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 min-[380px]:w-auto sm:self-auto"
        >
          {(loading || refreshing) && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>{refreshing ? "Memuat Ulang..." : "Muat Ulang"}</span>
        </button>
      </header>

      {/* Panel Filter */}
      <section
        aria-label="Filter dan pencarian audit log"
        className="surface-panel space-y-4 p-4 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
          <div className="min-w-0">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Cari ID entitas, endpoint, aktor, atau email..."
            />
          </div>

          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end xl:grid-cols-[minmax(0,12rem)_minmax(0,10.5rem)_minmax(0,10.5rem)_auto]">
            <div className="min-w-0 min-[420px]:col-span-2 sm:col-span-1">
              <label
                htmlFor="audit-entity-filter"
                className="block text-xs font-medium text-muted-foreground"
              >
                Entitas
              </label>
              <select
                id="audit-entity-filter"
                aria-label="Filter entitas"
                value={entityFilter}
                onChange={(e) => {
                  const nextEntity = e.target.value;
                  if (nextEntity === entityFilter && page === 1) return;
                  if (!isDateRangeInvalid) {
                    setData(null);
                    setLoading(true);
                  }
                  setEntityFilter(nextEntity);
                  setPage(1);
                }}
                className="input-field mt-1 min-w-0 w-full max-w-full"
              >
                {entityOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
                {!entityOptions.some((item) => item.id === entityFilter) && (
                  <option value={entityFilter}>
                    {formatEntityLabel(entityFilter)}
                  </option>
                )}
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="audit-date-from"
                className="block text-xs font-medium text-muted-foreground"
              >
                Dari
              </label>
              <input
                id="audit-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  if (e.target.value === dateFrom) return;
                  setDateFrom(e.target.value);
                  setPage(1);
                  if (!e.target.value || !dateTo || e.target.value <= dateTo) {
                    setData(null);
                    setLoading(true);
                  }
                }}
                className="input-field mt-1 min-w-0 w-full max-w-full tabular-nums"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="audit-date-to"
                className="block text-xs font-medium text-muted-foreground"
              >
                Sampai
              </label>
              <input
                id="audit-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  if (e.target.value === dateTo) return;
                  setDateTo(e.target.value);
                  setPage(1);
                  if (!dateFrom || !e.target.value || dateFrom <= e.target.value) {
                    setData(null);
                    setLoading(true);
                  }
                }}
                className="input-field mt-1 min-w-0 w-full max-w-full tabular-nums"
              />
            </div>

            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setData(null);
                  setLoading(true);
                  setDateFrom("");
                  setDateTo("");
                  setPage(1);
                }}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low min-[420px]:col-span-2 sm:col-span-1 sm:w-auto"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {isDateRangeInvalid && (
          <div
            role="alert"
            className="rounded-md border border-error/30 bg-error/5 px-3.5 py-2.5 text-sm font-medium text-error"
          >
            Tanggal mulai tidak boleh melebihi tanggal akhir.
          </div>
        )}

        {(entityIdFilter || userIdFilter) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
            <span className="text-xs font-semibold text-muted-foreground">
              Filter Aktif:
            </span>
            {entityIdFilter && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <span className="font-mono break-all">
                  Entity ID: {entityIdFilter}
                </span>
                <button
                  type="button"
                  aria-label="Hapus filter Entity ID"
                  onClick={() => {
                    setEntityIdFilter("");
                    setPage(1);
                    if (!isDateRangeInvalid) {
                      setData(null);
                      setLoading(true);
                    }
                  }}
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full transition-colors hover:bg-primary/20"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            )}
            {userIdFilter && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <span className="font-mono break-all">
                  User ID: {userIdFilter}
                </span>
                <button
                  type="button"
                  aria-label="Hapus filter User ID"
                  onClick={() => {
                    setUserIdFilter("");
                    setPage(1);
                    if (!isDateRangeInvalid) {
                      setData(null);
                      setLoading(true);
                    }
                  }}
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full transition-colors hover:bg-primary/20"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
        )}

        <div className="space-y-2 border-t border-border pt-3.5">
          <p className="text-xs font-semibold text-muted-foreground">Aksi</p>
          <div className="flex flex-wrap gap-1.5">
            {actionFilters.map((f) => {
              const isActive = actionFilter === f.id;
              const count =
                data?.actionCounts?.[f.id as AdminAuditAction | "ALL"];
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    const nextAction = f.id;
                    if (nextAction === actionFilter) return;
                    if (!isDateRangeInvalid) {
                      setData(null);
                      setLoading(true);
                    }
                    setActionFilter(nextAction);
                    setPage(1);
                  }}
                  className={`min-h-9 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-8 ${
                    isActive
                      ? "bg-primary font-semibold text-primary-foreground"
                      : "border border-border bg-surface-container-low text-muted-foreground hover:bg-surface-container hover:text-foreground"
                  }`}
                >
                  {f.label}
                  {count !== undefined && count > 0 && (
                    <span className="tabular-nums"> ({count})</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {!isDateRangeInvalid && error && data && (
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

      {/* Konten Utama */}
      {isDateRangeInvalid ? null : loading && !data ? (
        <div className="surface-panel py-14">
          <LoadingSpinner message="Memuat log audit..." />
        </div>
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => reload(false)} />
      ) : !data || data.logs.length === 0 ? (
        <EmptyState
          title={
            actionFilter !== "ALL"
              ? `Belum ada rekaman ${formatActionLabel(actionFilter as AdminAuditAction)}`
              : "Tidak ada log yang sesuai"
          }
          description={
            actionFilter !== "ALL" ||
            entityFilter !== "ALL" ||
            Boolean(entityIdFilter) ||
            Boolean(userIdFilter) ||
            Boolean(dateFrom) ||
            Boolean(dateTo) ||
            Boolean(query)
              ? "Ubah filter aksi, entitas, atau rentang tanggal."
              : "Aktivitas sistem akan tercatat otomatis di sini."
          }
          action={
            actionFilter !== "ALL" ||
            entityFilter !== "ALL" ||
            Boolean(entityIdFilter) ||
            Boolean(userIdFilter) ||
            Boolean(dateFrom) ||
            Boolean(dateTo) ||
            Boolean(query)
              ? {
                  label: "Reset Filter",
                  onClick: () => {
                    setData(null);
                    setLoading(true);
                    setActionFilter("ALL");
                    setEntityFilter("ALL");
                    setEntityIdFilter("");
                    setUserIdFilter("");
                    setDateFrom("");
                    setDateTo("");
                    setQuery("");
                    setSearch("");
                    setPage(1);
                  },
                }
              : undefined
          }
        />
      ) : (
        <section className="space-y-4">
          {/* Tabel Desktop */}
          <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel log audit sistem"
              className="overflow-x-auto overscroll-x-contain"
            >
              <table className="w-full min-w-[800px] text-left text-sm">
                <thead className="border-b border-border bg-surface-container-low text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3.5">
                      Waktu
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Aktor
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Aksi
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Entitas
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Ringkasan
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      Detail
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {data.logs.map((log) => (
                    <tr
                      key={log.id}
                      className="transition-colors hover:bg-surface-dim"
                    >
                      <td className="whitespace-nowrap px-4 py-3.5 align-top">
                        <div className="font-medium text-foreground">
                          <time
                            dateTime={log.createdAt}
                            className="tabular-nums"
                          >
                            {formatDateTime(log.createdAt)}
                          </time>
                        </div>
                        {log.maskedIpAddress && (
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            IP: {log.maskedIpAddress}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {log.actor ? (
                          <div>
                            <div className="break-words font-medium text-foreground">
                              {log.actor.name}
                            </div>
                            <div className="break-all text-xs text-muted-foreground">
                              {log.actorRole || log.actor.role} · {log.actor.maskedEmail}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {log.actorRole === "ANONYMOUS"
                              ? "Anonim"
                              : log.actorRole || "Sistem / Otomatis"}
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderActionBadge(log.action)}
                          {typeof log.statusCode === "number" && (
                            <span
                              className={`font-mono text-[11px] font-semibold tabular-nums ${
                                isFailedLog(log)
                                  ? "text-error"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {log.statusCode}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="max-w-[260px] px-4 py-3.5 align-top">
                        <div className="break-words font-semibold text-foreground">
                          {formatEntityLabel(log.entity)}
                        </div>
                        <div className="break-all font-mono text-xs text-muted-foreground">
                          {log.entityId ?? "—"}
                        </div>
                        {log.path && (
                          <div className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                            {log.method ? `${log.method} ` : ""}
                            {log.path}
                          </div>
                        )}
                      </td>

                      <td className="max-w-xs px-4 py-3.5 align-top">
                        <div className="truncate font-mono text-xs text-muted-foreground">
                          {summarizePayload(log.newValue ?? log.oldValue)}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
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

          {/* Kartu Mobile */}
          <div className="space-y-3 md:hidden">
            {data.logs.map((log) => {
              const summary = summarizePayload(log.newValue ?? log.oldValue);
              return (
                <article
                  key={log.id}
                  className="surface-panel space-y-2.5 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold text-foreground">
                        {formatEntityLabel(log.entity)}
                      </p>
                      <p className="break-all font-mono text-xs text-muted-foreground">
                        {log.entityId ?? "—"}
                      </p>
                      {log.path && (
                        <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                          {log.method ? `${log.method} ` : ""}
                          {log.path}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {renderActionBadge(log.action)}
                      {typeof log.statusCode === "number" && (
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums ${
                            isFailedLog(log)
                              ? "text-error"
                              : "text-muted-foreground"
                          }`}
                        >
                          {log.statusCode}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="break-words text-xs text-muted-foreground">
                    {log.actor ? (
                      <>
                        {log.actor.name} ({log.actorRole || log.actor.role})
                        {log.actor.maskedEmail && (
                          <span className="break-all">
                            {" "}
                            · {log.actor.maskedEmail}
                          </span>
                        )}
                      </>
                    ) : log.actorRole === "ANONYMOUS" ? (
                      "Anonim"
                    ) : (
                      log.actorRole || "Sistem / Otomatis"
                    )}{" "}
                    ·{" "}
                    <time dateTime={log.createdAt} className="tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </time>
                  </div>
                  {log.maskedIpAddress && (
                    <p className="font-mono text-[11px] text-muted-foreground">
                      IP: {log.maskedIpAddress}
                    </p>
                  )}
                  {summary !== "-" && (
                    <p className="truncate rounded-xs bg-surface-container-low px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
                      {summary}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedLog(log)}
                    className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                  >
                    Detail
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Paginasi */}
      {!isDateRangeInvalid && data && data.pagination.totalPages > 1 && (
        <div className="surface-panel flex flex-col items-center justify-between gap-3 p-4 text-center sm:flex-row sm:gap-4 sm:p-6 sm:text-left">
          <p className="text-xs tabular-nums text-muted-foreground">
            Menampilkan halaman {data.pagination.page} dari{" "}
            {data.pagination.totalPages} ({data.pagination.total} total rekaman)
          </p>
          <Pagination
            currentPage={data.pagination.page}
            totalPages={data.pagination.totalPages}
            disabled={loading || refreshing}
            onPageChange={(nextPage) => {
              if (nextPage === page) return;
              if (!isDateRangeInvalid) {
                setData(null);
                setLoading(true);
              }
              setPage(nextPage);
            }}
          />
        </div>
      )}

      {/* Modal Detail Audit Log */}
      <Modal
        isOpen={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        headerVariant="dark"
        bodyClassName="bg-background"
        size="lg"
        title={
          selectedLog
            ? `${formatEntityLabel(selectedLog.entity)} · ${formatActionLabel(selectedLog.action)}`
            : ""
        }
        footer={
          <button
            type="button"
            onClick={() => setSelectedLog(null)}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low sm:w-auto"
          >
            Tutup
          </button>
        }
      >
        {selectedLog && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-1 gap-4 rounded-md border border-border bg-card p-4 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase text-muted-foreground">
                  Aktor
                </dt>
                {selectedLog.actor ? (
                  <>
                    <dd className="mt-1 break-words font-medium text-foreground">
                      {selectedLog.actor.name} ({selectedLog.actorRole || selectedLog.actor.role})
                    </dd>
                    <dd className="break-all text-xs text-muted-foreground">
                      {selectedLog.actor.maskedEmail}
                    </dd>
                  </>
                ) : (
                  <dd className="mt-1 text-xs text-muted-foreground">
                    {selectedLog.actorRole === "ANONYMOUS"
                      ? "Anonim"
                      : selectedLog.actorRole || "Sistem"}
                  </dd>
                )}
              </div>

              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase text-muted-foreground">
                  Metadata
                </dt>
                <dd className="mt-1 break-all font-mono text-xs text-muted-foreground">
                  Kode: {selectedLog.entity} · {selectedLog.action}
                </dd>
                <dd className="break-all font-mono text-xs text-foreground">
                  ID: {selectedLog.entityId ?? "—"}
                </dd>
                {selectedLog.path && (
                  <dd className="break-all font-mono text-xs text-muted-foreground">
                    {selectedLog.method ? `${selectedLog.method} ` : ""}
                    {selectedLog.path}
                    {typeof selectedLog.statusCode === "number" && (
                      <span
                        className={
                          isFailedLog(selectedLog)
                            ? "font-semibold text-error"
                            : ""
                        }
                      >
                        {" "}
                        ({selectedLog.statusCode})
                      </span>
                    )}
                  </dd>
                )}
                {!selectedLog.path &&
                  typeof selectedLog.statusCode === "number" && (
                    <dd
                      className={`font-mono text-xs tabular-nums ${
                        isFailedLog(selectedLog)
                          ? "font-semibold text-error"
                          : "text-muted-foreground"
                      }`}
                    >
                      Status: {selectedLog.statusCode}
                    </dd>
                  )}
                {typeof selectedLog.durationMs === "number" && (
                  <dd className="font-mono text-xs tabular-nums text-muted-foreground">
                    Durasi: {selectedLog.durationMs} ms
                  </dd>
                )}
                <dd className="text-xs text-muted-foreground">
                  <time
                    dateTime={selectedLog.createdAt}
                    className="tabular-nums"
                  >
                    {formatDateTime(selectedLog.createdAt)}
                  </time>
                </dd>
                <dd className="break-all font-mono text-xs text-muted-foreground">
                  IP: {selectedLog.maskedIpAddress || "-"}
                </dd>
              </div>
            </dl>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Sebelum
                </p>
                <pre className="max-h-72 overflow-x-auto overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-card p-3.5 font-mono text-xs text-foreground">
                  {selectedLog.oldValue
                    ? JSON.stringify(selectedLog.oldValue, null, 2)
                    : "—"}
                </pre>
              </div>

              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Sesudah
                </p>
                <pre className="max-h-72 overflow-x-auto overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-card p-3.5 font-mono text-xs text-foreground">
                  {selectedLog.newValue
                    ? JSON.stringify(selectedLog.newValue, null, 2)
                    : "—"}
                </pre>
              </div>
            </div>

            {selectedLog.userAgent && (
              <div className="rounded-md border border-border bg-card p-3.5">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  User Agent
                </p>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                  {selectedLog.userAgent}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function AdminAuditLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="surface-panel py-14">
          <LoadingSpinner message="Memuat log audit..." />
        </div>
      }
    >
      <AdminAuditLogsContent />
    </Suspense>
  );
}
