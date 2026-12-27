"use client";

import Link from "next/link";
import StarProductsShowcase from "@/components/customer/StarProductsShowcase";
import { ErrorState, LoadingSpinner } from "@/components/ui";
import { useDataFetching } from "@/hooks";
import { getStarProducts } from "@/lib/api/products";

// Component utama halaman beranda customer
export default function HomePage() {
  const { data, isLoading, error, refetch } = useDataFetching(
    (signal) => getStarProducts(5, signal),
    [],
  );

  const products = data?.products ?? [];
  const mode = data?.mode ?? "best-selling";

  return (
    <main>
      {/* Band 1: Full-Bleed Dark Hero */}
      <section className="border-b border-white/10 bg-surface-dark text-white">
        <div className="container-custom py-12 sm:py-22 lg:py-28">
          <h1
            data-enter
            style={{ "--d": "0ms" } as React.CSSProperties}
            className="max-w-4xl break-words text-[clamp(2rem,1.35rem+3.2vw,4.75rem)] font-extrabold leading-[1.08] tracking-[-0.025em] text-white"
          >
            Bunga yang tepat,{" "}
            <span className="font-display font-normal italic text-kicker">
              dari kebun ke meja Anda
            </span>
            .
          </h1>
          <p
            data-enter
            style={{ "--d": "80ms" } as React.CSSProperties}
            className="mt-5 max-w-xl text-base leading-7 text-white/75 sm:text-lg"
          >
            Rangkaian bunga segar dari kebun dan florist pilihan wilayah Jawa Timur.
          </p>
          <div
            data-enter
            style={{ "--d": "150ms" } as React.CSSProperties}
            className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap"
          >
            <Link
              href="/products"
              className="btn-primary w-full px-6 sm:w-auto sm:min-w-[200px] sm:px-8"
            >
              Lihat Katalog
            </Link>
            <Link
              href="/stores"
              className="inline-flex h-14 w-full items-center justify-center rounded-xl border border-white/25 px-6 text-base font-semibold text-white transition-colors hover:bg-white/10 sm:w-auto sm:px-8"
            >
              Lihat Toko
            </Link>
          </div>
        </div>
      </section>

      {/* Band 2: Star Products (Paling Sering Dibeli Lintas Florist) */}
      <section id="products" className="bg-background py-12 sm:py-24">
        <div className="container-custom">
          <div className="mb-8 flex flex-col gap-3 border-b border-border pb-5 sm:mb-10 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:pb-6">
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
              Bunga paling{" "}
              <span className="font-display font-normal italic text-primary">
                sering dibeli
              </span>
            </h2>
            <Link
              href="/products"
              className="inline-flex min-h-11 shrink-0 items-center font-semibold text-primary underline-offset-4 hover:underline"
            >
              Lihat semua <span aria-hidden="true" className="ml-2">→</span>
            </Link>
          </div>

          {isLoading ? (
            <LoadingSpinner message="Memuat produk..." />
          ) : error ? (
            <ErrorState
              title="Produk belum bisa ditampilkan"
              error={error}
              onRetry={() => void refetch()}
            />
          ) : (
            <StarProductsShowcase products={products} mode={mode} />
          )}
        </div>
      </section>

      {/* Band 3: Full-Bleed Dark Supply Chain */}
      <section
        aria-labelledby="alur-heading"
        className="border-y border-white/10 bg-surface-dark py-12 text-white sm:py-24"
      >
        <div className="container-custom">
          <h2
            id="alur-heading"
            className="mx-auto max-w-3xl text-center text-2xl font-bold leading-tight tracking-[-0.02em] text-white sm:text-4xl lg:text-5xl"
          >
            Terhubung langsung dari{" "}
            <span className="font-display font-normal italic text-kicker">
              kebun, florist, hingga penerima
            </span>
            .
          </h2>

          <div className="mt-10 grid border-y border-white/15 lg:mt-14 lg:grid-cols-3">
            <div className="border-b border-white/15 py-6 sm:py-8 lg:border-b-0 lg:pr-8">
              <p className="text-xs font-medium tracking-[0.04em] text-kicker">
                Kebun &amp; Supplier
              </p>
              <h3 className="mt-2.5 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                Stok panen segar
              </h3>
              <p className="mt-2 text-sm leading-6 text-white/70 sm:text-base">
                Bunga potong harian dan jadwal panen langsung ke florist.
              </p>
            </div>

            <div className="border-b border-white/15 py-6 sm:py-8 lg:border-x lg:border-b-0 lg:px-8">
              <p className="text-xs font-medium tracking-[0.04em] text-kicker">
                Toko Florist
              </p>
              <h3 className="mt-2.5 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                Dirangkai sesuai pesanan
              </h3>
              <p className="mt-2 text-sm leading-6 text-white/70 sm:text-base">
                Dirangkai segar saat dipesan dan dikirim ke tujuan Anda.
              </p>
            </div>

            <div className="py-6 sm:py-8 lg:pl-8">
              <p className="text-xs font-medium tracking-[0.04em] text-kicker">
                Pembeli
              </p>
              <h3 className="mt-2.5 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                Pesan &amp; pantau mudah
              </h3>
              <p className="mt-2 text-sm leading-6 text-white/70 sm:text-base">
                Pilih toko favorit, bayar praktis, lalu pantau pengiriman.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Band 4: Light Bridge Before Darker Footer */}
      <section className="bg-surface-container-low py-12 sm:py-20">
        <div className="container-custom flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="max-w-xl text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
              Gabung bersama FloraHub.
            </h2>
            <p className="mt-2.5 max-w-lg text-sm text-muted-foreground sm:text-base">
              Buka toko florist atau pasarkan hasil panen kebun Anda.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link
              href="/auth/register?role=FLORIST"
              className="btn-primary w-full shrink-0 px-6 sm:w-auto sm:px-8"
            >
              Daftar Florist
            </Link>
            <Link
              href="/auth/register?role=SUPPLIER"
              className="btn-secondary w-full shrink-0 px-6 sm:w-auto sm:px-8"
            >
              Daftar Supplier
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
