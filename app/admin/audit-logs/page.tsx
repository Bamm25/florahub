"use client";

import Modal from "@/components/forms/Modal";
import EmptyState from "@/components/ui/EmptyState";
import ErrorState from "@/components/ui/ErrorState";
import FilterBar from "@/components/ui/FilterBar";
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
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

const actionFilters = [
  { id: "ALL", label: "Semua" },
  { id: "CREATE", label: "Create" },
  { id: "UPDATE", label: "Update" },
  { id: "DELETE", label: "Delete" },
  { id: "READ", label: "Read" },
  { id: "PAYMENT", label: "Payment" },
  { id: "LOGIN", label: "Login" },
  { id: "AUTH_FAILURE", label: "Auth Failure" },
  { id: "NOT_FOUND", label: "Not Found" },
  { id: "RATE_LIMITED", label: "Rate Limited" },
  { id: "SERVER_ERROR", label: "Server Error" },
  { id: "SECURITY_ALERT", label: "Security Alert" },
];

const entityOptions = [
  { id: "ALL", label: "Semua" },
  { id: "User", label: "User" },
  { id: "Order", label: "Order" },
  { id: "Payment", label: "Payment" },
  { id: "Product", label: "Product" },
  { id: "Coupon", label: "Coupon" },
  { id: "FlowerCategory", label: "Category" },
  { id: "Stock", label: "Stock" },
  { id: "StockTransaction", label: "Stock Transaction" },
  { id: "HarvestAnnouncement", label: "Harvest Plan" },
  { id: "HarvestPreOrder", label: "Pre-Order" },
  { id: "Shipment", label: "Shipment" },
  { id: "AuditLog", label: "Audit Log" },
  { id: "Endpoint", label: "Endpoint" },
];

const extraEntityLabels: Record<string, string> = {
  Dashboard: "Dashboard",
  Notification: "Notification",
  Address: "Address",
  FloristInventory: "Florist Inventory",
  FloristProfile: "Florist Profile",
  ProductComponent: "Product Component",
  ProductReview: "Product Review",
  RawMaterial: "Raw Material",
  Upload: "Upload",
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

function summarizePayload(payload: Record<string, unknown> | null): string {
  if (!payload) return "-";
  const entries = Object.entries(payload);
  if (entries.length === 0) return "-";
  return entries
    .slice(0, 3)
    .map(
      ([key, val]) =>
        `${key}: ${typeof val === "object" ? "{...}" : String(val)}`,
    )
    .join(" · ");
}

export default function AdminAuditLogsPage() {
  const [actionFilter, setActionFilter] = useState("ALL");
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AdminAuditLogsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItem | null>(
    null,
  );

  const isDateRangeInvalid =
    Boolean(dateFrom) && Boolean(dateTo) && dateFrom > dateTo;

  // Debounce pencarian teks 350ms
  useEffect(() => {
    if (query.trim() === search) return;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setSearch(query.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, search]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshKey((prev) => prev + 1);
  }, []);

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
            setData(res);
            setError(null);
            setLoading(false);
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
          onClick={reload}
          disabled={loading || isDateRangeInvalid}
          className="inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-2 rounded-sm border border-white/20 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 min-[380px]:w-auto sm:self-auto"
        >
          {loading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span>Muat Ulang</span>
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

          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end xl:grid-cols-[minmax(0,11rem)_minmax(0,11rem)_auto]">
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

        <div className="space-y-2 border-t border-border pt-3.5">
          <p className="text-xs font-semibold text-muted-foreground">Aksi</p>
          <FilterBar
            filters={actionFilters.map((f) => ({
              ...f,
              count: data?.actionCounts?.[f.id as AdminAuditAction | "ALL"],
            }))}
            activeFilter={actionFilter}
            onChange={(nextAction) => {
              if (nextAction === actionFilter) return;
              setLoading(true);
              setActionFilter(nextAction);
              setPage(1);
            }}
          />
        </div>

        <div className="space-y-2 border-t border-border pt-3.5">
          <p className="text-xs font-semibold text-muted-foreground">Entitas</p>
          <div className="flex flex-wrap gap-1.5">
            {entityOptions.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={entityFilter === item.id}
                onClick={() => {
                  if (item.id === entityFilter) return;
                  setLoading(true);
                  setEntityFilter(item.id);
                  setPage(1);
                }}
                className={`min-h-9 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-8 ${
                  entityFilter === item.id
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

      {/* Konten Utama */}
      {isDateRangeInvalid ? null : loading ? (
        <div className="surface-panel py-14">
          <LoadingSpinner message="Memuat log audit..." />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data || data.logs.length === 0 ? (
        <EmptyState
          title={
            actionFilter !== "ALL"
              ? `Belum ada rekaman ${actionFilter}`
              : "Tidak ada log yang sesuai"
          }
          description={
            actionFilter !== "ALL" ||
            entityFilter !== "ALL" ||
            Boolean(dateFrom) ||
            Boolean(dateTo) ||
            Boolean(query)
              ? "Ubah filter aksi, entitas, atau rentang tanggal."
              : "Aktivitas sistem akan tercatat otomatis di sini."
          }
          action={
            actionFilter !== "ALL" ||
            entityFilter !== "ALL" ||
            Boolean(dateFrom) ||
            Boolean(dateTo) ||
            Boolean(query)
              ? {
                  label: "Reset Filter",
                  onClick: () => {
                    setLoading(true);
                    setActionFilter("ALL");
                    setEntityFilter("ALL");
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
                            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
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
            {data.logs.map((log) => (
              <article key={log.id} className="surface-panel space-y-2.5 p-4">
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
                  <div className="shrink-0">
                    {renderActionBadge(log.action)}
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
                <button
                  type="button"
                  onClick={() => setSelectedLog(log)}
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  Detail
                </button>
              </article>
            ))}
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
            disabled={loading}
            onPageChange={(nextPage) => {
              setLoading(true);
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
                    {typeof selectedLog.statusCode === "number"
                      ? ` (${selectedLog.statusCode})`
                      : ""}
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
                <pre className="max-h-72 overflow-x-auto overflow-y-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-3.5 font-mono text-xs text-foreground">
                  {selectedLog.oldValue
                    ? JSON.stringify(selectedLog.oldValue, null, 2)
                    : "—"}
                </pre>
              </div>

              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Sesudah
                </p>
                <pre className="max-h-72 overflow-x-auto overflow-y-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-3.5 font-mono text-xs text-foreground">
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
