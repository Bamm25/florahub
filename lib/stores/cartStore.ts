import type { CartItem } from "@/types";
import { create } from "zustand";
import { persist } from "zustand/middleware";

// Interface data produk minimal saat ditambahkan ke keranjang belanja
interface AddToCartProduct {
  id: string;
  name: string;
  price: number;
  image: string | null;
  stock: number;
  floristId: string;
  floristName?: string;
  slug?: string;
}

// Interface data produk dari katalog untuk sinkronisasi harga, stok, & status aktif keranjang
export interface CatalogSyncProduct {
  id: string;
  name?: string;
  price?: number;
  stock?: number;
  isActive?: boolean;
  floristName?: string;
  slug?: string;
}

export interface CatalogSyncSummary {
  priceChangedCount: number;
  stockAdjustedCount: number;
  unavailableCount: number;
}

export interface AddItemResult {
  added: number;
  capped: boolean;
  quantity: number;
}

// Interface state dan aksi untuk store keranjang belanja
interface CartStore {
  items: CartItem[];
  _hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  addItem: (product: AddToCartProduct, quantity?: number) => AddItemResult;
  removeItem: (productId: string) => void;
  removeItemsByFlorist: (floristId: string) => void;
  keepOnlyFlorist: (floristId: string) => void;
  hydrateItemMetadata: (
    metaById: Record<string, { floristName?: string; slug?: string }>,
  ) => void;
  syncCatalogItems: (
    catalogById: Record<string, CatalogSyncProduct>,
    requestedIds?: string[],
  ) => CatalogSyncSummary;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  getTotal: () => number;
  getItemCount: () => number;
}

function clampQuantity(qty: number, stock: number): number {
  const normalized = Math.max(1, Math.floor(qty));
  return stock > 0 ? Math.min(normalized, stock) : normalized;
}

// Hook Zustand untuk mengelola state keranjang belanja dengan persistensi data
export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      _hasHydrated: false,
      setHasHydrated: (hydrated: boolean) => {
        set({ _hasHydrated: hydrated });
      },
      // Tambah item ke keranjang atau perbarui kuantitas jika sudah ada
      addItem: (product: AddToCartProduct, quantity: number = 1) => {
        const requestedQty = Math.max(1, Math.floor(quantity));
        const currentItems = get().items;
        const existingItem = currentItems.find(
          (item) => item.productId === product.id,
        );

        if (product.stock <= 0) {
          return {
            added: 0,
            capped: true,
            quantity: existingItem?.quantity ?? 0,
          };
        }

        if (existingItem) {
          const prevQuantity = existingItem.quantity;
          const nextQuantity = clampQuantity(
            prevQuantity + requestedQty,
            product.stock,
          );
          const added = Math.max(0, nextQuantity - prevQuantity);
          const capped = prevQuantity + requestedQty > product.stock;

          set((state) => ({
            items: state.items.map((item) =>
              item.productId === product.id
                ? {
                    ...item,
                    stock: product.stock,
                    price: product.price,
                    isActive: true,
                    floristName: product.floristName ?? item.floristName,
                    slug: product.slug ?? item.slug,
                    quantity: nextQuantity,
                  }
                : item,
            ),
          }));

          return { added, capped, quantity: nextQuantity };
        }

        const nextQuantity = clampQuantity(requestedQty, product.stock);
        const capped = requestedQty > product.stock;
        const newItem: CartItem = {
          productId: product.id,
          name: product.name,
          price: product.price,
          image: product.image,
          quantity: nextQuantity,
          stock: product.stock,
          isActive: true,
          floristId: product.floristId,
          floristName: product.floristName,
          slug: product.slug,
        };

        set((state) => ({ items: [...state.items, newItem] }));

        return { added: nextQuantity, capped, quantity: nextQuantity };
      },
      // Hapus item dari keranjang berdasarkan ID produk
      removeItem: (productId: string) => {
        set((state) => ({
          items: state.items.filter((item) => item.productId !== productId),
        }));
      },
      // Hapus seluruh item milik satu florist tertentu dari keranjang
      removeItemsByFlorist: (floristId: string) => {
        set((state) => ({
          items: state.items.filter((item) => item.floristId !== floristId),
        }));
      },
      // Sisakan hanya item dari satu florist yang dipilih untuk checkout
      keepOnlyFlorist: (floristId: string) => {
        set((state) => ({
          items: state.items.filter((item) => item.floristId === floristId),
        }));
      },
      // Lengkapi metadata nama toko & slug pada item lama yang sudah tersimpan di localStorage
      hydrateItemMetadata: (metaById) => {
        set((state) => {
          let changed = false;
          const nextItems = state.items.map((item) => {
            const meta = metaById[item.productId];
            if (!meta) return item;
            const nextFloristName = meta.floristName || item.floristName;
            const nextSlug = meta.slug || item.slug;
            if (
              nextFloristName === item.floristName &&
              nextSlug === item.slug
            ) {
              return item;
            }
            changed = true;
            return {
              ...item,
              floristName: nextFloristName,
              slug: nextSlug,
            };
          });
          return changed ? { items: nextItems } : state;
        });
      },
      // Sinkronkan harga, stok, status aktif, nama produk, nama toko, & slug dari katalog terbaru
      syncCatalogItems: (catalogById, requestedIds) => {
        const state = get();
        const requestedSet = requestedIds ? new Set(requestedIds) : null;
        let priceChangedCount = 0;
        let stockAdjustedCount = 0;
        let unavailableCount = 0;
        let changed = false;

        const nextItems = state.items.map((item) => {
          const live = catalogById[item.productId];

          if (!live) {
            if (requestedSet && requestedSet.has(item.productId)) {
              unavailableCount += 1;
              if (item.isActive !== false || item.stock !== 0) {
                changed = true;
                return {
                  ...item,
                  isActive: false,
                  stock: 0,
                };
              }
            }
            return item;
          }

          const nextPrice =
            typeof live.price === "number" ? live.price : item.price;
          const nextStock =
            typeof live.stock === "number" ? live.stock : item.stock;
          const nextIsActive = live.isActive ?? true;
          const nextName = live.name?.trim() || item.name;
          const nextFloristName = live.floristName?.trim() || item.floristName;
          const nextSlug = live.slug?.trim() || item.slug;

          let nextQuantity = item.quantity;
          if (nextStock > 0 && item.quantity > nextStock) {
            nextQuantity = nextStock;
            stockAdjustedCount += 1;
          }

          if (nextPrice !== item.price) {
            priceChangedCount += 1;
          }

          if (!nextIsActive || nextStock <= 0) {
            unavailableCount += 1;
          }

          const prevIsActive = item.isActive ?? true;
          if (
            nextPrice !== item.price ||
            nextStock !== item.stock ||
            nextIsActive !== prevIsActive ||
            nextQuantity !== item.quantity ||
            nextName !== item.name ||
            nextFloristName !== item.floristName ||
            nextSlug !== item.slug
          ) {
            changed = true;
            return {
              ...item,
              name: nextName,
              price: nextPrice,
              stock: nextStock,
              isActive: nextIsActive,
              quantity: nextQuantity,
              floristName: nextFloristName,
              slug: nextSlug,
            };
          }

          return item;
        });

        if (changed) {
          set({ items: nextItems });
        }

        return {
          priceChangedCount,
          stockAdjustedCount,
          unavailableCount,
        };
      },
      // Perbarui kuantitas item produk tertentu di keranjang
      updateQuantity: (productId: string, quantity: number) => {
        set((state) => ({
          items: state.items.map((item) =>
            item.productId === productId
              ? { ...item, quantity: clampQuantity(quantity, item.stock) }
              : item,
          ),
        }));
      },
      // Kosongkan seluruh isi keranjang belanja
      clearCart: () => {
        set({ items: [] });
      },
      getTotal: () => {
        const { items } = get();
        return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      },
      getItemCount: () => {
        return get().items.reduce((sum, item) => sum + item.quantity, 0);
      },
    }),
    {
      name: "florahub-cart",
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);
