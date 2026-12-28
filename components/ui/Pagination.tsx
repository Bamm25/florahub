"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
  variant?: "numbers" | "compact";
  className?: string;
}

/**
 * Komponen navigasi halaman reusable untuk daftar terpaginasi.
 */
export default function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  disabled = false,
  ariaLabel = "Navigasi halaman",
  variant = "numbers",
  className = "",
}: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  if (variant === "compact") {
    return (
      <nav
        aria-label={ariaLabel}
        className={`flex flex-wrap items-center justify-between gap-2 text-sm sm:gap-4 ${className}`.trim()}
      >
        <button
          type="button"
          className="btn-secondary h-10 px-3 py-0 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
          disabled={safePage <= 1 || disabled}
          onClick={() => {
            const prevPage = Math.max(1, safePage - 1);
            if (prevPage === safePage) return;
            onPageChange(prevPage);
          }}
        >
          Sebelumnya
        </button>
        <span className="text-xs font-medium tabular-nums text-muted-foreground">
          Hal. {safePage} / {totalPages}
        </span>
        <button
          type="button"
          className="btn-secondary h-10 px-3 py-0 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
          disabled={safePage >= totalPages || disabled}
          onClick={() => {
            const nextPage = Math.min(totalPages, safePage + 1);
            if (nextPage === safePage) return;
            onPageChange(nextPage);
          }}
        >
          Berikutnya
        </button>
      </nav>
    );
  }

  return (
    <nav
      aria-label={ariaLabel}
      className={`flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 ${className}`.trim()}
    >
      <button
        type="button"
        onClick={() => {
          const prevPage = Math.max(1, safePage - 1);
          if (prevPage === safePage) return;
          onPageChange(prevPage);
        }}
        disabled={safePage <= 1 || disabled}
        aria-label="Halaman sebelumnya"
        className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface transition-colors hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50 sm:h-11 sm:w-11"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="flex flex-wrap items-center justify-center gap-1">
        {Array.from({ length: totalPages }, (_, index) => {
          const page = index + 1;
          const showPage =
            page === 1 ||
            page === totalPages ||
            (page >= safePage - 1 && page <= safePage + 1);

          if (showPage) {
            const isActive = safePage === page;
            return (
              <button
                key={page}
                type="button"
                onClick={() => {
                  if (page === safePage) return;
                  onPageChange(page);
                }}
                disabled={disabled || isActive}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-medium tabular-nums transition-colors sm:h-10 sm:w-10 sm:text-sm ${
                  isActive
                    ? `cursor-default border-primary bg-primary text-primary-foreground ${
                        disabled ? "opacity-50" : ""
                      }`
                    : "cursor-pointer border-border bg-surface hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50"
                }`}
              >
                {page}
              </button>
            );
          }

          if (page === safePage - 2 || page === safePage + 2) {
            return (
              <span
                key={page}
                aria-hidden="true"
                className="px-1.5 text-muted-foreground sm:px-2"
              >
                ...
              </span>
            );
          }

          return null;
        })}
      </div>

      <button
        type="button"
        onClick={() => {
          const nextPage = Math.min(totalPages, safePage + 1);
          if (nextPage === safePage) return;
          onPageChange(nextPage);
        }}
        disabled={safePage >= totalPages || disabled}
        aria-label="Halaman berikutnya"
        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface transition-colors hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </button>
    </nav>
  );
}
