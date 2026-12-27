import prisma from "@/lib/prisma";
import { getAllPublicStores } from "@/lib/public-store";
import { getPublicStoreShowcaseData } from "@/lib/public-store-metrics";
import StoresDirectoryClient, {
  type PublicStoreDirectoryItem,
} from "@/components/customer/StoresDirectoryClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Daftar Toko Florist",
  description:
    "Jelajahi toko florist terpercaya di FloraHub dengan karangan bunga segar berkualitas.",
};

// Halaman daftar direktori toko florist rekanan terpercaya
export default async function StoresPage() {
  const stores = await getAllPublicStores(prisma);
  const showcaseByStoreId = await getPublicStoreShowcaseData(
    prisma,
    stores.map((store) => store.id),
  );

  const distinctCities = new Set(
    stores
      .map((s) => s.floristProfile?.defaultAddress?.city)
      .filter((city): city is string => Boolean(city)),
  );
  const totalProducts = stores.reduce(
    (sum, s) => sum + s._count.products,
    0,
  );

  const serializedStores: PublicStoreDirectoryItem[] = stores.map((store) => {
    const shopName = store.floristProfile?.shopName || store.name;
    const logo = store.floristProfile?.logo || store.image;
    const banner = store.floristProfile?.banner || null;
    const description = store.floristProfile?.shopDescription || null;
    const location = store.floristProfile?.defaultAddress;
    const metrics = showcaseByStoreId[store.id] ?? {
      previewImages: [],
      categories: [],
      minPrice: null,
      totalSold: 0,
      averageRating: null,
      reviewCount: 0,
      activeProductCount: store._count.products,
    };

    return {
      id: store.id,
      shopName,
      logo,
      banner,
      description,
      city: location?.city ?? null,
      province: location?.province ?? null,
      productCount: store._count.products,
      metrics,
    };
  });

  return (
    <main className="min-h-dvh bg-background pb-16 sm:pb-24">
      {/* Full-Bleed Dark Editorial Directory Header */}
      <section className="border-b border-white/10 bg-surface-dark py-10 text-white sm:py-14">
        <div className="container-custom">
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Toko Florist{" "}
            <span className="font-display font-normal italic text-kicker">
              Lokal
            </span>
          </h1>
          <p className="mt-2.5 text-sm tabular-nums text-white/70 sm:text-base">
            {stores.length} toko · {distinctCities.size || 0} kota · {totalProducts} produk
          </p>
        </div>
      </section>

      {/* Grid & Filter Direktori Studio */}
      <section className="container-custom mt-10 sm:mt-14">
        <div className="@container">
          <StoresDirectoryClient stores={serializedStores} />
        </div>
      </section>
    </main>
  );
}
