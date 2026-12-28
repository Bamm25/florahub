"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft } from "lucide-react";
import CartTable from "@/components/customer/CartTable";
import { ConfirmDialog, LoadingSpinner } from "@/components/ui";
import {
  useCartStore,
  type CatalogSyncProduct,
} from "@/lib/stores/cartStore";
import { formatRupiah } from "@/lib/utils/formatters";
import type { CartItem } from "@/types";

interface FloristGroupSummary {
  floristId: string;
  floristName: string;
  itemCount: number;
  subtotal: number;
}

interface CatalogSyncResponse {
  success?: boolean;
  data?: {
    products?: Array<{
      id: string;
      name?: string;
      price?: number;
      stock?: number;
      isActive?: boolean;
      slug?: string;
      florist?: {
        name?: string;
        floristProfile?: {
          shopName?: string;
        } | null;
      } | null;
    }>;
  };
}

// Halaman keranjang belanja editorial dengan pengelompokan per toko florist dan sinkronisasi katalog langsung
export default function CartPage() {
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartStore((state) => state._hasHydrated);
  const total = useCartStore((state) => state.getTotal());
  const clearCart = useCartStore((state) => state.clearCart);
  const keepOnlyFlorist = useCartStore((state) => state.keepOnlyFlorist);
  const syncCatalogItems = useCartStore((state) => state.syncCatalogItems);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [pendingKeepFlorist, setPendingKeepFlorist] = useState<{
    floristId: string;
    floristName: string;
    removedCount: number;
    otherStoreCount: number;
  } | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const lastSyncedKeyRef = useRef<string>("");

  const productIdsKey = useMemo(() => {
    const unique = Array.from(new Set(items.map((item) => item.productId)));
    unique.sort();
    return unique.join(",");
  }, [items]);

  // Sinkronkan harga, stok, & status aktif seluruh item di keranjang dari katalog saat halaman dimuat
  useEffect(() => {
    if (!hasHydrated || !productIdsKey) return;
    if (lastSyncedKeyRef.current === productIdsKey) return;

    const uniqueIds = productIdsKey.split(",").filter(Boolean);
    if (uniqueIds.length === 0) return;

    const controller = new AbortController();

    async function syncLiveCatalog() {
      try {
        const res = await fetch(
          `/api/products?ids=${encodeURIComponent(uniqueIds.join(","))}&limit=100`,
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!res.ok || controller.signal.aborted) return;
        const payload = (await res.json()) as CatalogSyncResponse;
        const products = payload.data?.products ?? [];
        if (controller.signal.aborted) return;

        const catalogById: Record<string, CatalogSyncProduct> = {};
        for (const prod of products) {
          catalogById[prod.id] = {
            id: prod.id,
            name: prod.name,
            price: prod.price,
            stock: prod.stock,
            isActive: prod.isActive ?? true,
            slug: prod.slug,
            floristName:
              prod.florist?.floristProfile?.shopName || prod.florist?.name,
          };
        }

        lastSyncedKeyRef.current = productIdsKey;
        const summary = syncCatalogItems(catalogById, uniqueIds);
        const parts: string[] = [];
        if (summary.priceChangedCount > 0) {
          parts.push(
            `${summary.priceChangedCount} produk mengalami perubahan harga`,
          );
        }
        if (summary.stockAdjustedCount > 0) {
          parts.push(
            `jumlah ${summary.stockAdjustedCount} produk disesuaikan dengan stok tersedia`,
          );
        }
        if (summary.unavailableCount > 0) {
          parts.push(
            `${summary.unavailableCount} produk tidak tersedia atau stok habis`,
          );
        }
        if (parts.length > 0 && !controller.signal.aborted) {
          setSyncNotice(`Data keranjang diperbarui: ${parts.join(", ")}.`);
        }
      } catch {
        // Biarkan isi keranjang tetap tampil jika jaringan sementara terganggu
      }
    }

    void syncLiveCatalog();
    return () => controller.abort();
  }, [hasHydrated, productIdsKey, syncCatalogItems]);

  if (!hasHydrated) {
    return (
      <div className="container-custom py-12">
        <LoadingSpinner message="Memuat keranjang belanja..." />
      </div>
    );
  }

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const groupMap = new Map<string, CartItem[]>();
  for (const item of items) {
    const existing = groupMap.get(item.floristId);
    if (existing) {
      existing.push(item);
    } else {
      groupMap.set(item.floristId, [item]);
    }
  }

  const floristGroups: FloristGroupSummary[] = Array.from(
    groupMap.entries(),
  ).map(([floristId, groupItems], idx) => {
    const namedItem = groupItems.find((i) => i.floristName?.trim());
    return {
      floristId,
      floristName: namedItem?.floristName?.trim() || `Toko Florist #${idx + 1}`,
      itemCount: groupItems.reduce((sum, i) => sum + i.quantity, 0),
      subtotal: groupItems.reduce((sum, i) => sum + i.price * i.quantity, 0),
    };
  });

  const distinctFlorists = floristGroups.length;
  const hasMultipleFlorists = distinctFlorists > 1;
  const unavailableItems = items.filter(
    (item) => item.stock <= 0 || item.isActive === false,
  );
  const hasUnavailableItems = unavailableItems.length > 0;

  return (
    <main className="min-h-dvh bg-background pb-16 sm:pb-24">
      {/* Full-Bleed Dark Editorial Masthead */}
      <section className="border-b border-white/10 bg-surface-dark py-10 text-white sm:py-14">
        <div className="container-custom">
          {items.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-3 py-1 text-kicker">
                1. Keranjang
              </span>
              <span className="text-white/40" aria-hidden="true">
                →
              </span>
              <span className="inline-flex items-center rounded-full border border-white/10 px-3 py-1 text-white/55">
                2. Checkout
              </span>
            </div>
          )}

          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                Keranjang{" "}
                <span className="font-display font-normal italic text-kicker">
                  Belanja
                </span>
              </h1>
              <p className="mt-2 text-base tabular-nums text-white/70">
                {items.length > 0
                  ? hasMultipleFlorists
                    ? `${itemCount} produk · ${distinctFlorists} toko`
                    : `${itemCount} produk · ${floristGroups[0]?.floristName}`
                  : "Keranjang masih kosong."}
              </p>
            </div>

            {items.length > 0 && (
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  href="/products"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-kicker underline-offset-4 hover:text-white hover:underline"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Lanjut Belanja
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/80 transition-colors hover:border-error/40 hover:bg-error/10 hover:text-white"
                >
                  Kosongkan
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="container-custom pt-8 sm:pt-12">
        {items.length === 0 ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-8 text-center sm:p-12">
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Keranjang masih kosong
            </h2>
            <p className="mt-2.5 text-base text-muted-foreground">
              Pilih bunga favorit Anda di katalog.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
              <Link href="/products" className="btn-primary w-full px-6 sm:w-auto sm:px-8">
                Lihat Katalog
                <span aria-hidden="true">→</span>
              </Link>
              <Link href="/stores" className="btn-secondary w-full px-6 sm:w-auto sm:px-8">
                Lihat Toko
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-10 xl:gap-14">
            {/* Items Column */}
            <div className="min-w-0 space-y-5">
              {syncNotice && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-container-low p-4 text-sm text-foreground"
                >
                  <span className="min-w-0 flex-1">{syncNotice}</span>
                  <button
                    type="button"
                    onClick={() => setSyncNotice(null)}
                    className="min-h-9 shrink-0 px-2 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Tutup
                  </button>
                </div>
              )}

              {hasMultipleFlorists && (
                <div
                  role="alert"
                  className="rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm text-foreground sm:p-5"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle
                      className="mt-0.5 h-5 w-5 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground">
                        Checkout diproses per 1 toko.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {floristGroups.map((group) => (
                          <button
                            key={group.floristId}
                            type="button"
                            onClick={() =>
                              setPendingKeepFlorist({
                                floristId: group.floristId,
                                floristName: group.floristName,
                                removedCount: itemCount - group.itemCount,
                                otherStoreCount: floristGroups.length - 1,
                              })
                            }
                            className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                          >
                            <span className="truncate">
                              Pakai {group.floristName}
                            </span>
                            <span className="shrink-0 tabular-nums text-muted-foreground">
                              ({group.itemCount})
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <CartTable />
            </div>

            {/* Sticky Receipt Summary Column */}
            <aside className="min-w-0 lg:sticky lg:top-24">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-surface-dark p-5 text-white sm:p-7">
                <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Ringkasan Belanja
                </h2>

                <dl className="mt-5 space-y-3.5 border-t border-white/10 pt-5 text-sm">
                  {!hasMultipleFlorists && floristGroups[0] ? (
                    <>
                      <div className="flex items-center justify-between gap-3 text-white/75">
                        <dt className="shrink-0">Toko</dt>
                        <dd className="min-w-0 truncate text-right font-semibold text-kicker">
                          {floristGroups[0].floristName}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-white/75">
                        <dt className="min-w-0">Subtotal ({itemCount} produk)</dt>
                        <dd className="shrink-0 font-semibold tabular-nums text-white">
                          {formatRupiah(total)}
                        </dd>
                      </div>
                    </>
                  ) : (
                    floristGroups.map((group) => (
                      <div
                        key={group.floristId}
                        className="flex items-center justify-between gap-3 text-white/75"
                      >
                        <dt className="min-w-0 truncate">
                          {group.floristName} ({group.itemCount})
                        </dt>
                        <dd className="shrink-0 font-semibold tabular-nums text-white">
                          {formatRupiah(group.subtotal)}
                        </dd>
                      </div>
                    ))
                  )}
                  <div className="flex items-center justify-between gap-3 text-white/75">
                    <dt className="shrink-0">Ongkos kirim</dt>
                    <dd className="text-right text-xs text-white/60">
                      Dihitung saat checkout
                    </dd>
                  </div>
                </dl>

                <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-white/10 pt-6">
                  <div>
                    <span className="text-sm font-medium text-white/75">
                      Total
                    </span>
                    <p className="text-xs text-white/45">
                      Belum termasuk ongkir
                    </p>
                  </div>
                  <p className="break-words text-xl font-extrabold tracking-tight tabular-nums text-white sm:text-3xl">
                    {formatRupiah(total)}
                  </p>
                </div>

                {hasMultipleFlorists ? (
                  <button
                    type="button"
                    disabled
                    className="btn-primary mt-6 w-full cursor-not-allowed px-5 text-sm font-semibold opacity-60"
                  >
                    Pilih 1 Toko untuk Checkout
                  </button>
                ) : hasUnavailableItems ? (
                  <div className="mt-6 space-y-2.5">
                    <button
                      type="button"
                      disabled
                      className="btn-primary w-full cursor-not-allowed px-5 text-sm font-semibold opacity-60"
                    >
                      Checkout Tidak Tersedia
                    </button>
                    <p
                      role="alert"
                      className="text-center text-xs text-warning"
                    >
                      Hapus {unavailableItems.length} produk yang stoknya habis
                      atau tidak tersedia untuk melanjutkan checkout.
                    </p>
                  </div>
                ) : (
                  <Link
                    href="/checkout"
                    className="btn-primary mt-6 w-full px-5 text-base font-semibold"
                  >
                    Checkout
                    <span aria-hidden="true">→</span>
                  </Link>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(pendingKeepFlorist)}
        onClose={() => setPendingKeepFlorist(null)}
        onConfirm={() => {
          if (!pendingKeepFlorist) return;
          keepOnlyFlorist(pendingKeepFlorist.floristId);
          setPendingKeepFlorist(null);
        }}
        title={
          pendingKeepFlorist
            ? `Sisakan produk dari ${pendingKeepFlorist.floristName}?`
            : ""
        }
        description={
          pendingKeepFlorist
            ? `${pendingKeepFlorist.removedCount} produk dari ${pendingKeepFlorist.otherStoreCount} toko lain akan dihapus dari keranjang Anda.`
            : ""
        }
        confirmLabel="Sisakan Toko Ini"
        cancelLabel="Batal"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          clearCart();
          setConfirmClearOpen(false);
        }}
        title="Kosongkan keranjang?"
        description="Semua produk di keranjang akan dihapus."
        confirmLabel="Kosongkan"
        cancelLabel="Batal"
        variant="danger"
      />
    </main>
  );
}
