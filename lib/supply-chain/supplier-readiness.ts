export interface SupplierAddressRecord {
  id: string;
  userId?: string;
  label: string;
  recipientName: string;
  phone: string;
  fullAddress: string;
  city: string;
  province: string;
  postalCode: string;
  latitude?: number | null;
  longitude?: number | null;
  isDefault: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface SupplierPickupReadiness {
  isReady: boolean;
  missingFields: string[];
  defaultAddress: {
    id: string;
    label: string;
    recipientName: string;
    phone: string;
    fullAddress: string;
    city: string;
    province: string;
    postalCode: string;
    isDefault: boolean;
  } | null;
}

export function isValidSupplierPostalCode(
  value: string | null | undefined,
): boolean {
  return Boolean(value && /^\d{5}$/.test(value.trim()));
}

export function isValidSupplierPhone(
  value: string | null | undefined,
): boolean {
  if (!value) return false;
  const normalized = value.replace(/\D/g, "").replace(/^62/, "0");
  return /^0\d{8,13}$/.test(normalized);
}

/**
 * Evaluasi kesiapan data penjemputan kebun supplier agar sesuai syarat
 * perhitungan ongkir dan pembuatan resi otomatis.
 */
export function evaluateSupplierPickupReadiness(
  user: { name?: string | null; phone?: string | null } | null | undefined,
  addresses: SupplierAddressRecord[],
): SupplierPickupReadiness {
  const missingFields: string[] = [];

  if (!user?.name?.trim()) {
    missingFields.push("Nama kebun pada profil akun");
  }

  if (!isValidSupplierPhone(user?.phone)) {
    missingFields.push("Nomor telepon aktif pada profil akun kebun");
  }

  const defaultAddr =
    addresses.find((address) => address.isDefault) ?? addresses[0] ?? null;

  if (!defaultAddr) {
    missingFields.push("Alamat penjemputan kebun (minimal 1 alamat utama)");
  } else {
    if (!defaultAddr.recipientName?.trim()) {
      missingFields.push("Nama kontak/PIC penjemputan pada alamat utama");
    }
    if (!defaultAddr.fullAddress?.trim()) {
      missingFields.push("Alamat lengkap kebun pada alamat utama");
    }
    if (!isValidSupplierPostalCode(defaultAddr.postalCode)) {
      missingFields.push("Kode pos 5 digit Indonesia pada alamat utama");
    }
    if (!isValidSupplierPhone(defaultAddr.phone)) {
      missingFields.push("Nomor telepon PIC yang valid pada alamat utama");
    }
  }

  return {
    isReady: missingFields.length === 0,
    missingFields,
    defaultAddress: defaultAddr
      ? {
          id: defaultAddr.id,
          label: defaultAddr.label,
          recipientName: defaultAddr.recipientName,
          phone: defaultAddr.phone,
          fullAddress: defaultAddr.fullAddress,
          city: defaultAddr.city,
          province: defaultAddr.province,
          postalCode: defaultAddr.postalCode,
          isDefault: defaultAddr.isDefault,
        }
      : null,
  };
}
