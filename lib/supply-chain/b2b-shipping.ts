import prisma from "@/lib/prisma";
import { getBiteshipClient } from "@/lib/biteship";
import type { BiteshipRateItem } from "@/lib/biteship";
import {
  B2B_STEM_WEIGHT_GRAMS,
  MIN_B2B_WEIGHT_GRAMS,
  SUPPORTED_COURIER_LIST,
} from "@/lib/config/domain";
import { formatRupiah } from "@/lib/utils/formatters";
import { reportServerError } from "@/lib/server-error-report";

export interface B2BShippingRateQuote {
  rate_id: string;
  rate_name: string;
  courier: {
    code: string;
    name: string;
    service_name: string;
    service_code: string;
  };
  price: number;
  estimated_days: string;
}

export interface B2BShippingQuotesResult {
  origin: { city: string; postalCode: string };
  destination: { city: string; postalCode: string };
  weightInGrams: number;
  rates: B2BShippingRateQuote[];
  cheapest: B2BShippingRateQuote;
}

export class B2BShippingError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function hasLockedB2BCourier(
  courier?: string | null,
  service?: string | null,
): boolean {
  const code = courier?.trim().toLowerCase() || "";
  const svc = service?.trim().toLowerCase() || "";
  return Boolean(code && svc && code !== "default");
}

export function matchB2BShippingRate(
  rates: B2BShippingRateQuote[],
  courier: string,
  service: string,
): B2BShippingRateQuote | undefined {
  const targetCourier = courier.trim().toLowerCase();
  const targetService = service.trim().toLowerCase();
  return rates.find(
    (rate) =>
      (rate.courier.code.toLowerCase() === targetCourier ||
        rate.courier.name.toLowerCase() === targetCourier) &&
      (rate.courier.service_code.toLowerCase() === targetService ||
        rate.courier.service_name.toLowerCase() === targetService),
  );
}

export function filterLockedB2BRates(
  rates: B2BShippingRateQuote[],
  courier?: string | null,
  service?: string | null,
): B2BShippingRateQuote[] {
  if (!hasLockedB2BCourier(courier, service)) {
    return rates;
  }
  const targetCourier = courier!.trim().toLowerCase();
  const targetService = service!.trim().toLowerCase();
  return rates.filter(
    (rate) =>
      (rate.courier.code.toLowerCase() === targetCourier ||
        rate.courier.name.toLowerCase() === targetCourier) &&
      (rate.courier.service_code.toLowerCase() === targetService ||
        rate.courier.service_name.toLowerCase() === targetService),
  );
}

export function calculateB2BWeightGrams(quantity: number): number {
  return Math.max(MIN_B2B_WEIGHT_GRAMS, quantity * B2B_STEM_WEIGHT_GRAMS);
}

export async function calculateB2BShippingQuotes(params: {
  supplierId: string;
  floristId: string;
  itemName: string;
  itemValue: number;
  quantity: number;
}): Promise<B2BShippingQuotesResult> {
  const supplierAddress = await prisma.address.findFirst({
    where: { userId: params.supplierId },
    orderBy: { isDefault: "desc" },
  });
  if (!supplierAddress || !/^\d{5}$/.test(supplierAddress.postalCode)) {
    throw new B2BShippingError(
      400,
      "Alamat kebun supplier belum memiliki kode pos 5 digit yang valid",
    );
  }

  let floristAddress = await prisma.address.findFirst({
    where: { userId: params.floristId, isDefault: true },
  });
  if (!floristAddress) {
    floristAddress = await prisma.address.findFirst({
      where: { userId: params.floristId },
    });
  }
  if (!floristAddress || !/^\d{5}$/.test(floristAddress.postalCode)) {
    throw new B2BShippingError(
      400,
      "Alamat toko florist Anda belum dilengkapi kode pos 5 digit yang valid. Atur di menu Profil & Alamat terlebih dahulu.",
    );
  }

  const weightInGrams = calculateB2BWeightGrams(params.quantity);
  const items: BiteshipRateItem[] = [
    {
      name: `Bunga Potong Segar - ${params.itemName}`,
      value: Math.max(1000, Math.round(params.itemValue)),
      quantity: 1,
      height: 20,
      length: 40,
      width: 20,
      weight: weightInGrams,
    },
  ];

  try {
    const biteshipClient = getBiteshipClient();
    const ratesData = await biteshipClient.getRates(
      Number.parseInt(supplierAddress.postalCode, 10),
      Number.parseInt(floristAddress.postalCode, 10),
      items,
      SUPPORTED_COURIER_LIST,
    );

    const rates: B2BShippingRateQuote[] = (ratesData.pricing || [])
      .map((r) => {
        const code = (r.courier_code || r.company || "").trim().toLowerCase();
        const serviceCode = (r.courier_service_code || "").trim().toLowerCase();
        const price = Math.round(r.price);
        return {
          courier: {
            code,
            name: r.courier_name,
            service_name: r.courier_service_name,
            service_code: serviceCode,
          },
          price,
          estimated_days: r.duration || r.shipment_duration_range || "1-2 hari",
          rate_id: `${code}-${serviceCode}`,
          rate_name: `${r.courier_name} ${r.courier_service_name} (${r.duration || "1-2 hari"}) - ${formatRupiah(price)}`,
        };
      })
      .sort((a, b) => a.price - b.price);

    if (rates.length === 0) {
      throw new B2BShippingError(
        400,
        "Belum ada layanan kurir tersedia untuk rute kebun ke toko Anda",
      );
    }

    return {
      origin: {
        city: supplierAddress.city,
        postalCode: supplierAddress.postalCode,
      },
      destination: {
        city: floristAddress.city,
        postalCode: floristAddress.postalCode,
      },
      weightInGrams,
      rates,
      cheapest: rates[0],
    };
  } catch (error) {
    if (error instanceof B2BShippingError) throw error;
    reportServerError("Error calculating B2B Biteship rates:", error);
    throw new B2BShippingError(
      502,
      "Gagal menghitung tarif kurir Biteship saat ini",
    );
  }
}
