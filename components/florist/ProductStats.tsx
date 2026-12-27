// Interface data produk untuk ringkasan statistik
interface Product {
  isActive: boolean;
  stock: number;
}

// Props interface untuk komponen ringkasan statistik produk
interface ProductStatsProps {
  products: Product[];
}

// Komponen panel statistik metrik produk katalog florist
export default function ProductStats({ products }: ProductStatsProps) {
  const totalProducts = Array.isArray(products) ? products.length : 0;
  const activeCount = Array.isArray(products) ? products.filter((p) => p.isActive).length : 0;
  const outOfStockCount = Array.isArray(products) ? products.filter((p) => p.stock === 0).length : 0;
  const lowStockCount = Array.isArray(products)
    ? products.filter((p) => p.stock > 0 && p.stock < 10).length
    : 0;

  const stats = [
    { label: "Total katalog", value: totalProducts, accent: "text-foreground" },
    { label: "Produk aktif", value: activeCount, accent: "text-success" },
    { label: "Stok habis", value: outOfStockCount, accent: outOfStockCount > 0 ? "text-error" : "text-foreground" },
    { label: "Stok menipis (< 10)", value: lowStockCount, accent: lowStockCount > 0 ? "text-warning" : "text-foreground" },
  ];

  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-4">
      {stats.map((s, idx) => (
        <div
          key={s.label}
          className={`min-w-0 p-4 sm:p-6 ${idx < 2 ? "border-b border-border lg:border-b-0" : ""} ${idx % 2 === 0 ? "border-r border-border" : ""} ${idx === 1 ? "lg:border-r lg:border-border" : ""}`}
        >
          <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">{s.label}</p>
          <p className={`mt-2 text-xl font-bold tabular-nums sm:text-3xl ${s.accent}`}>
            {s.value.toLocaleString("id-ID")}
          </p>
        </div>
      ))}
    </div>
  );
}
