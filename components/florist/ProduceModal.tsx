"use client";

import { useState, useEffect } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import Modal from "@/components/forms/Modal";
import { produceFloristProduct } from "@/lib/api/florist";
import { ApiClientError } from "@/lib/api/client";

type InsufficientMaterialItem =
  | string
  | {
      name?: string;
      material?: string;
      required?: number;
      available?: number;
      unit?: string;
    };

function extractInsufficientMaterials(err: ApiClientError): string[] {
  const fromData =
    err.data &&
    typeof err.data === "object" &&
    "insufficientMaterials" in err.data
      ? (err.data as { insufficientMaterials?: unknown }).insufficientMaterials
      : undefined;
  const fromErrors =
    err.errors &&
    typeof err.errors === "object" &&
    "insufficientMaterials" in err.errors
      ? (
          err.errors as unknown as { insufficientMaterials?: unknown }
        ).insufficientMaterials
      : undefined;

  const raw = Array.isArray(fromData)
    ? fromData
    : Array.isArray(fromErrors)
      ? fromErrors
      : null;
  if (!raw) return [];

  return (raw as InsufficientMaterialItem[])
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") {
        const label = item.name || item.material || "Bahan baku";
        const unit = item.unit ? ` ${item.unit}` : "";
        if (item.required != null && item.available != null) {
          return `${label} (butuh ${item.required}${unit}, tersedia ${item.available}${unit})`;
        }
        return label;
      }
      return "";
    })
    .filter(Boolean);
}

async function fetchProductComponents(
  product: Pick<Product, "id">,
  signal?: AbortSignal,
): Promise<ProductComponent[] | null> {
  try {
    const res = await fetch(`/api/florist/products/${product.id}/components`, {
      signal,
      cache: "no-store",
    });
    const json = await res.json();
    if (!signal?.aborted && json.success && Array.isArray(json.data?.items)) {
      return json.data.items.map(
        (item: {
          id: string;
          quantity: number;
          inventory: {
            id: string;
            currentStock?: number;
            quantity?: number;
            stock: { name: string; variety: string | null; unit: string };
          };
        }) => ({
          id: item.id,
          quantity: item.quantity,
          inventory: {
            id: item.inventory.id,
            quantity:
              item.inventory.currentStock ?? item.inventory.quantity ?? 0,
            stock: item.inventory.stock,
          },
        }),
      );
    }
  } catch {
    // Abaikan error memuat komponen opsional saat modal ditutup
  }
  return null;
}

// Interface komponen bahan baku BOM untuk perakitan produk
interface ProductComponent {
  id: string;
  quantity: number;
  inventory: {
    id: string;
    quantity: number;
    stock: {
      name: string;
      variety: string | null;
      unit: string;
    };
  };
}

// Interface data produk florist yang akan dirakit
interface Product {
  id: string;
  name: string;
  stock: number;
  productComponents?: ProductComponent[];
}

// Props interface untuk modal perakitan dan produksi produk jadi
interface ProduceModalProps {
  isOpen: boolean;
  product: Product | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onOpenBOM?: () => void;
}

// Modal formulir perakitan produk florist dengan pengurangan stok bahan baku otomatis
export default function ProduceModal({
  isOpen,
  product,
  onClose,
  onSuccess,
  onOpenBOM,
}: ProduceModalProps) {
  const [quantity, setQuantity] = useState("1");
  const [isProducing, setIsProducing] = useState(false);
  const [error, setError] = useState("");
  const [insufficientMaterials, setInsufficientMaterials] = useState<string[]>(
    [],
  );
  const [loadedComponents, setLoadedComponents] = useState<ProductComponent[]>(
    product?.productComponents || []
  );

  const handleClose = () => {
    setError("");
    setInsufficientMaterials([]);
    onClose();
  };

  // Ambil data komponen BOM terbaru saat modal dibuka
  useEffect(() => {
    if (!isOpen || !product?.id) return;

    const controller = new AbortController();
    void fetchProductComponents({ id: product.id }, controller.signal).then((items) => {
      if (!controller.signal.aborted && items) {
        setLoadedComponents(items);
      }
    });

    return () => controller.abort();
  }, [isOpen, product?.id]);

  const handleProduce = async () => {
    if (!product) return;

    const qty = Number(quantity);
    if (isNaN(qty) || qty <= 0) {
      setError("Jumlah produksi harus lebih dari 0");
      setInsufficientMaterials([]);
      return;
    }

    setIsProducing(true);
    setError("");
    setInsufficientMaterials([]);

    try {
      const data = await produceFloristProduct(product.id, qty);

      const summaryMessage = `Berhasil memproduksi ${qty} unit "${product.name}". Stok produk jadi bertambah menjadi ${product.stock + qty} unit dan bahan baku telah dikurangi sesuai BOM.${data.lowStockTriggered ? " Perhatian: beberapa bahan baku mencapai batas stok rendah." : ""}`;

      if (data.lowStockTriggered && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("florahub:notifications-updated"));
      }
      setQuantity("1");
      setError("");
      setInsufficientMaterials([]);
      onSuccess(summaryMessage);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        const insufficient = extractInsufficientMaterials(err);
        if (insufficient.length > 0) {
          setError("Bahan baku tidak mencukupi untuk produksi:");
          setInsufficientMaterials(insufficient);
          void fetchProductComponents(product).then((items) => {
            if (items) setLoadedComponents(items);
          });
          return;
        }
        if (err.status === 400 && /tidak mencukupi/i.test(err.message)) {
          void fetchProductComponents(product).then((items) => {
            if (items) setLoadedComponents(items);
          });
        }
      }
      setInsufficientMaterials([]);
      setError(err instanceof Error ? err.message : "Gagal memproduksi produk");
    } finally {
      setIsProducing(false);
    }
  };

  if (!product) return null;

  const hasBOM = loadedComponents && loadedComponents.length > 0;
  const qty = Number(quantity) || 0;
  const maxProducible = hasBOM
    ? Math.min(
        ...loadedComponents.map((comp) =>
          Math.floor(comp.inventory.quantity / Math.max(1, comp.quantity))
        )
      )
    : 0;
  const allMaterialsSufficient =
    hasBOM &&
    qty > 0 &&
    loadedComponents.every((comp) => comp.inventory.quantity >= comp.quantity * qty);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="md"
      headerVariant="dark"
      title={`Produksi: ${product.name}`}
      subtitle={`Stok saat ini: ${product.stock} unit`}
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-container-low sm:w-auto"
            disabled={isProducing}
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleProduce}
            disabled={isProducing || !hasBOM || qty <= 0 || !allMaterialsSufficient}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {isProducing && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>{isProducing ? "Memproduksi..." : "Produksi Sekarang"}</span>
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-error/20 bg-error/5 p-3.5"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-error"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-1.5 text-sm text-error">
              <p className="whitespace-pre-line font-medium">{error}</p>
              {insufficientMaterials.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-xs tabular-nums text-error/90">
                  {insufficientMaterials.map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {!hasBOM && (
          <div className="flex items-start gap-3 rounded-xl border border-warning/25 bg-warning/5 p-4">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <p className="text-sm font-semibold text-warning">
                  Produk ini belum memiliki Bill of Materials (BOM)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {onOpenBOM
                    ? "Atur komponen bahan baku terlebih dahulu sebelum merakit stok produk jadi."
                    : "Tambahkan komponen bahan baku terlebih dahulu melalui tombol \"BOM\" pada kartu produk."}
                </p>
              </div>
              {onOpenBOM && (
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onOpenBOM();
                  }}
                  className="inline-flex min-h-9 items-center justify-center rounded-sm bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  Atur BOM Sekarang
                </button>
              )}
            </div>
          </div>
        )}

        <div className="space-y-4 rounded-2xl border border-border bg-surface-container-low/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold tracking-normal text-foreground">
                Jumlah Produksi
              </h3>
              <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                Maks. dapat dirakit sekarang:{" "}
                <strong className="font-semibold text-foreground">
                  {maxProducible} unit
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {["1", "3", "5", "10"].map((presetQty) => (
                <button
                  key={presetQty}
                  type="button"
                  disabled={isProducing || !hasBOM}
                  onClick={() => {
                    setQuantity(presetQty);
                    setError("");
                    setInsufficientMaterials([]);
                  }}
                  className={`min-h-10 rounded-sm border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors sm:min-h-8 sm:px-2.5 sm:py-1 ${
                    quantity === presetQty
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  +{presetQty} unit
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="produce-quantity-input"
              className="mb-1.5 block text-xs font-medium text-foreground"
            >
              Jumlah unit
            </label>
            <input
              id="produce-quantity-input"
              type="number"
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                if (error) setError("");
                if (insufficientMaterials.length > 0) {
                  setInsufficientMaterials([]);
                }
              }}
              placeholder="1"
              min="1"
              className="input-field w-full text-sm tabular-nums"
              disabled={isProducing || !hasBOM}
            />
            {qty > 0 && (
              <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                Estimasi stok produk jadi:{" "}
                <strong className="font-semibold text-foreground">
                  {product.stock} → {product.stock + qty} unit
                </strong>
              </p>
            )}
          </div>
        </div>

        {hasBOM && qty > 0 && loadedComponents && (
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold tracking-normal text-foreground">
                Kebutuhan Bahan Baku
              </h3>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  allMaterialsSufficient
                    ? "border-success/25 bg-success/10 text-success"
                    : "border-error/25 bg-error/10 text-error"
                }`}
              >
                {allMaterialsSufficient ? "Semua bahan cukup" : "Bahan tidak cukup"}
              </span>
            </div>

            <div className="space-y-2.5">
              {loadedComponents.map((comp) => {
                const required = comp.quantity * qty;
                const available = comp.inventory.quantity;
                const sufficient = available >= required;
                const unit = comp.inventory.stock.unit || "tangkai";

                return (
                  <div
                    key={comp.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
                      sufficient
                        ? "border-border bg-surface-container-low/60"
                        : "border-error/25 bg-error/5"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {comp.inventory.stock.name}
                        {comp.inventory.stock.variety && (
                          <span className="ml-1 text-xs font-normal text-muted-foreground">
                            ({comp.inventory.stock.variety})
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        {comp.quantity} {unit} per buket
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p
                        className={`text-sm font-semibold ${
                          sufficient ? "text-foreground" : "text-error"
                        }`}
                      >
                        {required} {unit}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Tersedia: {available} {unit}
                      </p>
                    </div>
                    {!sufficient && (
                      <AlertCircle className="h-4 w-4 flex-shrink-0 text-error" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
