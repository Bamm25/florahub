import type { Product } from "@/types";
import ProductCard from "./ProductCard";

// Props interface untuk komponen grid layout produk
interface ProductGridProps {
  products: Product[];
  featuredFirst?: boolean;
}

// Render grid layout produk editorial atau empty state
export default function ProductGrid({
  products,
  featuredFirst = false,
}: ProductGridProps) {
  if (products.length === 0) {
    return (
      <div className="flex min-h-[280px] items-center justify-center rounded-2xl border border-dashed border-border bg-card/40 p-8 sm:p-12">
        <div className="text-center">
          <p className="text-base font-semibold text-foreground">
            Tidak ada produk ditemukan
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Coba sesuaikan kata kunci pencarian atau filter kategori Anda.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-6 @xl:grid-cols-2 @4xl:grid-cols-3">
        {products.map((product, index) => (
          <ProductCard
            key={product.id}
            product={product}
            featured={featuredFirst && index === 0 && products.length >= 4}
          />
        ))}
      </div>
    </div>
  );
}
