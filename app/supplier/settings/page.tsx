"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { AlertTriangle, ArrowLeft, Edit2, Loader2, Trash2 } from "lucide-react";
import { ConfirmDialog, ErrorState, LoadingSpinner } from "@/components/ui";
import Modal from "@/components/forms/Modal";
import {
  createSupplierAddress,
  deleteSupplierAddress,
  getSupplierProfile,
  updateSupplierAddress,
  updateSupplierProfile,
  type SupplierAddress,
  type SupplierProfilePayload,
} from "@/lib/api/supplier";
import {
  isValidSupplierPhone,
  isValidSupplierPostalCode,
} from "@/lib/supply-chain/supplier-readiness";

interface AddressFormState {
  label: string;
  recipientName: string;
  phone: string;
  fullAddress: string;
  city: string;
  province: string;
  postalCode: string;
  isDefault: boolean;
}

const EMPTY_ADDRESS_FORM: AddressFormState = {
  label: "",
  recipientName: "",
  phone: "",
  fullAddress: "",
  city: "",
  province: "",
  postalCode: "",
  isDefault: false,
};

function sanitizeReturnTo(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/supplier") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\")
  ) {
    return null;
  }
  if (trimmed === "/supplier/settings") return null;
  return trimmed;
}

function SupplierSettingsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { update: updateSession } = useSession();

  const safeReturnTo = sanitizeReturnTo(searchParams.get("returnTo"));

  const [data, setData] = useState<SupplierProfilePayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form Profil & Kontak Kebun
  const [profileForm, setProfileForm] = useState({ name: "", phone: "" });
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Modal Tambah/Edit Alamat Penjemputan
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [editingAddress, setEditingAddress] = useState<SupplierAddress | null>(
    null,
  );
  const [addressForm, setAddressForm] =
    useState<AddressFormState>(EMPTY_ADDRESS_FORM);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  // Aksi Set Default & Hapus Alamat
  const [changingDefaultId, setChangingDefaultId] = useState<string | null>(
    null,
  );
  const [pendingDeleteAddress, setPendingDeleteAddress] =
    useState<SupplierAddress | null>(null);
  const [isDeletingAddress, setIsDeletingAddress] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "status" | "error";
    message: string;
  } | null>(null);

  const reloadProfile = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const payload = await getSupplierProfile();
      setData(payload);
      setProfileForm({
        name: payload.user.name || "",
        phone: payload.user.phone || "",
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memuat pengaturan kebun supplier",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const payload = await getSupplierProfile(controller.signal);
        if (!controller.signal.aborted) {
          setData(payload);
          setProfileForm({
            name: payload.user.name || "",
            phone: payload.user.phone || "",
          });
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Gagal memuat pengaturan kebun supplier",
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, []);

  async function handleSaveProfile(event: React.FormEvent) {
    event.preventDefault();
    setFeedback(null);

    const trimmedName = profileForm.name.trim();
    const trimmedPhone = profileForm.phone.trim();

    if (trimmedName.length < 3) {
      setFeedback({
        type: "error",
        message: "Nama kebun minimal 3 karakter.",
      });
      return;
    }

    if (!isValidSupplierPhone(trimmedPhone)) {
      setFeedback({
        type: "error",
        message:
          "Nomor telepon harus 10–14 digit diawali 0 atau 62 (contoh: 081234567890).",
      });
      return;
    }

    try {
      setIsSavingProfile(true);
      const updated = await updateSupplierProfile({
        name: trimmedName,
        phone: trimmedPhone,
      });
      setData(updated);
      setProfileForm({
        name: updated.user.name || "",
        phone: updated.user.phone || "",
      });

      await updateSession({ name: updated.user.name });
      window.dispatchEvent(
        new CustomEvent("florahub:supplier-profile-updated", {
          detail: { name: updated.user.name },
        }),
      );
      router.refresh();
      setFeedback({
        type: "status",
        message: "Profil dan nomor telepon kebun berhasil disimpan.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan perubahan profil kebun.",
      });
    } finally {
      setIsSavingProfile(false);
    }
  }

  function openAddressModal(address?: SupplierAddress) {
    setAddressError(null);
    if (address) {
      setEditingAddress(address);
      setAddressForm({
        label: address.label,
        recipientName: address.recipientName,
        phone: address.phone,
        fullAddress: address.fullAddress,
        city: address.city,
        province: address.province,
        postalCode: address.postalCode,
        isDefault: address.isDefault,
      });
    } else {
      const hasNoAddresses = (data?.addresses.length ?? 0) === 0;
      setEditingAddress(null);
      setAddressForm({
        label: hasNoAddresses ? "Kebun Utama" : "",
        recipientName: data?.user.name || "",
        phone: data?.user.phone || "",
        fullAddress: "",
        city: "",
        province: "Jawa Timur",
        postalCode: "",
        isDefault: hasNoAddresses,
      });
    }
    setShowAddressModal(true);
  }

  function closeAddressModal() {
    if (isSavingAddress) return;
    setShowAddressModal(false);
    setEditingAddress(null);
    setAddressError(null);
  }

  async function handleSaveAddress(event: React.FormEvent) {
    event.preventDefault();
    setAddressError(null);

    const postal = addressForm.postalCode.trim();
    if (!/^\d{5}$/.test(postal)) {
      setAddressError(
        "Kode pos wajib tepat 5 digit angka Indonesia (contoh: 65311).",
      );
      return;
    }

    if (!isValidSupplierPhone(addressForm.phone)) {
      setAddressError(
        "Nomor telepon PIC harus 10–14 digit diawali 0 atau 62 (contoh: 081234567890).",
      );
      return;
    }

    try {
      setIsSavingAddress(true);
      const payload = {
        label: addressForm.label.trim(),
        recipientName: addressForm.recipientName.trim(),
        phone: addressForm.phone.trim(),
        fullAddress: addressForm.fullAddress.trim(),
        city: addressForm.city.trim(),
        province: addressForm.province.trim(),
        postalCode: postal,
        isDefault: addressForm.isDefault,
      };

      if (editingAddress) {
        await updateSupplierAddress(editingAddress.id, payload);
      } else {
        await createSupplierAddress(payload);
      }

      const refreshed = await getSupplierProfile();
      setData(refreshed);
      setShowAddressModal(false);
      setEditingAddress(null);
      router.refresh();
      setFeedback({
        type: "status",
        message: editingAddress
          ? "Alamat penjemputan kebun berhasil diperbarui."
          : "Alamat penjemputan kebun berhasil ditambahkan.",
      });
    } catch (err) {
      setAddressError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan alamat penjemputan kebun.",
      );
    } finally {
      setIsSavingAddress(false);
    }
  }

  async function handleSetDefault(addressId: string) {
    setFeedback(null);
    setChangingDefaultId(addressId);
    try {
      await updateSupplierAddress(addressId, { isDefault: true });
      const refreshed = await getSupplierProfile();
      setData(refreshed);
      router.refresh();
      setFeedback({
        type: "status",
        message: "Alamat penjemputan utama berhasil diperbarui.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Gagal menjadikan alamat utama.",
      });
    } finally {
      setChangingDefaultId(null);
    }
  }

  async function handleConfirmDeleteAddress() {
    if (!pendingDeleteAddress) return;
    setFeedback(null);
    setIsDeletingAddress(true);
    try {
      await deleteSupplierAddress(pendingDeleteAddress.id);
      const refreshed = await getSupplierProfile();
      setData(refreshed);
      router.refresh();
      setFeedback({
        type: "status",
        message: "Alamat penjemputan kebun berhasil dihapus.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error ? err.message : "Gagal menghapus alamat kebun.",
      });
    } finally {
      setIsDeletingAddress(false);
      setPendingDeleteAddress(null);
    }
  }

  if (isLoading) {
    return <LoadingSpinner message="Memuat pengaturan kebun..." />;
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Pengaturan Kebun Belum Dapat Dimuat"
        error={error || "Data pengaturan tidak ditemukan"}
        onRetry={() => void reloadProfile()}
      />
    );
  }

  const { user, addresses, pickupReadiness } = data;
  const sortedAddresses = addresses.toSorted(
    (a, b) => Number(b.isDefault) - Number(a.isDefault),
  );
  const isOnlyOneAddress = sortedAddresses.length <= 1;
  const forceDefaultCheckbox =
    (!editingAddress && sortedAddresses.length === 0) ||
    (Boolean(editingAddress?.isDefault) && isOnlyOneAddress);

  return (
    <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      {/* Masthead */}
      <section className="flex flex-col gap-4 rounded-[24px] border border-white/10 bg-surface-dark px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-8">
        <div className="min-w-0 space-y-2">
          {safeReturnTo && (
            <Link
              href={safeReturnTo}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/75 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kembali</span>
            </Link>
          )}
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
            Pengaturan Kebun
          </h1>
          <p className="text-sm text-white/65">
            Kelola kontak kebun dan titik penjemputan kurir untuk perhitungan
            ongkos kirim otomatis.
          </p>
        </div>
        <span
          className={`inline-flex w-fit shrink-0 items-center rounded-full border px-3 py-1 text-xs font-semibold ${
            pickupReadiness.isReady
              ? "border-success/30 bg-success/15 text-success"
              : "border-warning/35 bg-warning/15 text-warning"
          }`}
        >
          {pickupReadiness.isReady
            ? "Siap Penjemputan Kurir"
            : "Perlu Dilengkapi"}
        </span>
      </section>

      {/* Banner status kesiapan jika belum lengkap */}
      {!pickupReadiness.isReady && (
        <section
          role="alert"
          aria-label="Checklist kelengkapan penjemputan"
          className="flex items-start gap-3 rounded-2xl border border-warning/35 bg-warning/10 p-4 sm:p-5"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1.5">
            <h2 className="text-sm font-bold text-foreground">
              Lengkapi data berikut agar kurir dapat menghitung ongkir &amp;
              menjemput paket
            </h2>
            <ul className="list-disc space-y-0.5 pl-4 text-xs font-medium text-foreground">
              {pickupReadiness.missingFields.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Feedback simpan / error */}
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-error/30 bg-error/5 text-error"
              : "border-success/30 bg-success/10 text-success"
          }`}
        >
          <span className="min-w-0 break-words">{feedback.message}</span>
          <div className="flex shrink-0 items-center gap-3">
            {feedback.type === "status" && safeReturnTo && (
              <Link
                href={safeReturnTo}
                className="inline-flex items-center gap-1 rounded-sm border border-success/35 bg-surface px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kembali ke halaman sebelumnya</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Grid 2 Bagian Utama */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Bagian 1: Profil & Kontak Kebun */}
        <div className="min-w-0 lg:col-span-5">
          <section className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="border-b border-border p-4 sm:p-6">
              <h2 className="text-base font-bold tracking-tight text-foreground">
                Profil &amp; Kontak Kebun
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Nama dan nomor telepon aktif digunakan sebagai identitas
                pengirim pada resi kurir.
              </p>
            </div>

            <form
              onSubmit={handleSaveProfile}
              className="space-y-4 p-4 sm:p-6"
            >
              <div>
                <label
                  htmlFor="supplier-name-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Nama Kebun / Supplier <span className="text-error">*</span>
                </label>
                <input
                  id="supplier-name-input"
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={profileForm.name}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, name: e.target.value })
                  }
                  className="input-field"
                  placeholder="Contoh: Kebun Mawar Selecta Batu"
                />
              </div>

              <div>
                <label
                  htmlFor="supplier-phone-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Nomor Telepon Kontak <span className="text-error">*</span>
                </label>
                <input
                  id="supplier-phone-input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={profileForm.phone}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, phone: e.target.value })
                  }
                  className="input-field tabular-nums"
                  placeholder="081234567890"
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Gunakan nomor Indonesia aktif 10–14 digit (diawali 0 atau 62).
                </p>
              </div>

              <div>
                <label
                  htmlFor="supplier-email-readonly"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Email Akun
                </label>
                <input
                  id="supplier-email-readonly"
                  type="email"
                  value={user.email}
                  readOnly
                  disabled
                  className="input-field cursor-not-allowed bg-surface-container-low text-muted-foreground"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
                >
                  {isSavingProfile && (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {isSavingProfile ? "Menyimpan..." : "Simpan Profil Kebun"}
                  </span>
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Bagian 2: Alamat Penjemputan Kebun */}
        <div className="min-w-0 lg:col-span-7">
          <section className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:p-6">
              <div>
                <h2 className="text-base font-bold tracking-tight text-foreground">
                  Alamat Penjemputan Kebun
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Titik asal kurir untuk hitung ongkir dan penjemputan paket
                  bunga.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openAddressModal()}
                className="inline-flex min-h-10 items-center rounded-sm bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:min-h-9"
              >
                Tambah Alamat
              </button>
            </div>

            <div className="p-4 sm:p-6">
              {sortedAddresses.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-surface-container-lowest px-4 py-10 text-center">
                  <p className="text-sm font-semibold text-foreground">
                    Belum ada alamat penjemputan kebun
                  </p>
                  <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                    Tambahkan alamat kebun lengkap dengan kode pos 5 digit agar
                    florist dapat menghitung ongkir dan Anda dapat menerbitkan
                    resi pengiriman.
                  </p>
                  <button
                    type="button"
                    onClick={() => openAddressModal()}
                    className="mt-4 inline-flex min-h-10 items-center rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    Tambah Alamat Kebun Pertama
                  </button>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {sortedAddresses.map((address) => {
                    const hasValidPostal = isValidSupplierPostalCode(
                      address.postalCode,
                    );
                    const hasValidPhone = isValidSupplierPhone(address.phone);
                    const needsFix = !hasValidPostal || !hasValidPhone;

                    return (
                      <article
                        key={address.id}
                        className={`rounded-2xl border p-4 transition-colors ${
                          address.isDefault
                            ? "border-primary/40 bg-primary/[0.04]"
                            : "border-border bg-card"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="break-words text-sm font-bold text-foreground">
                                {address.label}
                              </h3>
                              {address.isDefault && (
                                <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                                  Alamat Utama
                                </span>
                              )}
                              {needsFix && (
                                <span className="inline-flex items-center rounded-full border border-warning/35 bg-warning/15 px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                                  Perlu Diperbaiki
                                </span>
                              )}
                            </div>

                            <p className="mt-2 break-words text-xs font-semibold text-foreground">
                              {address.recipientName} ·{" "}
                              <span className="tabular-nums text-muted-foreground">
                                {address.phone}
                              </span>
                            </p>
                            <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">
                              {address.fullAddress}
                            </p>
                            <p className="mt-0.5 break-words text-xs text-muted-foreground">
                              {address.city}, {address.province}{" "}
                              <span className="font-semibold tabular-nums text-foreground">
                                {address.postalCode}
                              </span>
                            </p>

                            {needsFix && (
                              <p className="mt-2 text-[11px] font-medium text-warning">
                                {!hasValidPostal
                                  ? "Kode pos harus tepat 5 digit angka. "
                                  : ""}
                                {!hasValidPhone
                                  ? "Nomor telepon PIC belum valid."
                                  : ""}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openAddressModal(address)}
                              aria-label={`Ubah alamat ${address.label}`}
                              title="Edit alamat"
                              className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:bg-surface-container-low sm:h-8 sm:w-8"
                            >
                              <Edit2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              disabled={isOnlyOneAddress}
                              onClick={() => setPendingDeleteAddress(address)}
                              aria-label={`Hapus alamat ${address.label}`}
                              title={
                                isOnlyOneAddress
                                  ? "Minimal 1 alamat penjemputan harus tersimpan"
                                  : "Hapus alamat"
                              }
                              className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-error/20 bg-error/5 text-error transition-colors hover:bg-error/10 disabled:opacity-40 sm:h-8 sm:w-8"
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </div>

                        {!address.isDefault && (
                          <div className="mt-3 border-t border-border pt-2.5">
                            <button
                              type="button"
                              onClick={() => void handleSetDefault(address.id)}
                              disabled={changingDefaultId !== null}
                              className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline disabled:opacity-50"
                            >
                              {changingDefaultId === address.id && (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Jadikan Alamat Penjemputan Utama</span>
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Modal Tambah / Edit Alamat Penjemputan Kebun */}
      <Modal
        isOpen={showAddressModal}
        onClose={closeAddressModal}
        size="md"
        headerVariant="dark"
        title={
          editingAddress
            ? "Edit Alamat Penjemputan Kebun"
            : "Tambah Alamat Penjemputan Kebun"
        }
        subtitle="Pastikan alamat lengkap dan kode pos 5 digit sesuai lokasi penjemputan kurir."
      >
        <form onSubmit={handleSaveAddress} className="space-y-4">
          {addressError && (
            <div
              role="alert"
              className="rounded-xl border border-error/30 bg-error/5 p-3 text-xs text-error"
            >
              {addressError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="supplier-addr-label"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Label Alamat <span className="text-error">*</span>
              </label>
              <input
                id="supplier-addr-label"
                type="text"
                required
                maxLength={50}
                value={addressForm.label}
                onChange={(e) =>
                  setAddressForm({ ...addressForm, label: e.target.value })
                }
                className="input-field"
                placeholder="Kebun Utama Batu"
              />
            </div>

            <div>
              <label
                htmlFor="supplier-addr-recipient"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Nama Kontak / PIC <span className="text-error">*</span>
              </label>
              <input
                id="supplier-addr-recipient"
                type="text"
                required
                minLength={3}
                maxLength={200}
                autoComplete="name"
                value={addressForm.recipientName}
                onChange={(e) =>
                  setAddressForm({
                    ...addressForm,
                    recipientName: e.target.value,
                  })
                }
                className="input-field"
                placeholder="Nama pengelola / PIC kebun"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="supplier-addr-phone"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Nomor Telepon PIC <span className="text-error">*</span>
            </label>
            <input
              id="supplier-addr-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              value={addressForm.phone}
              onChange={(e) =>
                setAddressForm({ ...addressForm, phone: e.target.value })
              }
              className="input-field tabular-nums"
              placeholder="081234567890"
            />
          </div>

          <div>
            <label
              htmlFor="supplier-addr-street"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Alamat Lengkap Kebun <span className="text-error">*</span>
            </label>
            <textarea
              id="supplier-addr-street"
              autoComplete="street-address"
              required
              minLength={10}
              value={addressForm.fullAddress}
              onChange={(e) =>
                setAddressForm({
                  ...addressForm,
                  fullAddress: e.target.value,
                })
              }
              className="input-field min-h-[84px]"
              placeholder="Jl. Raya Selecta No. 12, Bumiaji, Kota Batu"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="supplier-addr-city"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Kota / Kabupaten <span className="text-error">*</span>
              </label>
              <input
                id="supplier-addr-city"
                type="text"
                required
                autoComplete="address-level2"
                value={addressForm.city}
                onChange={(e) =>
                  setAddressForm({ ...addressForm, city: e.target.value })
                }
                className="input-field"
                placeholder="Batu"
              />
            </div>

            <div>
              <label
                htmlFor="supplier-addr-province"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Provinsi <span className="text-error">*</span>
              </label>
              <input
                id="supplier-addr-province"
                type="text"
                required
                autoComplete="address-level1"
                value={addressForm.province}
                onChange={(e) =>
                  setAddressForm({ ...addressForm, province: e.target.value })
                }
                className="input-field"
                placeholder="Jawa Timur"
              />
            </div>

            <div>
              <label
                htmlFor="supplier-addr-postal"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Kode Pos <span className="text-error">*</span>
              </label>
              <input
                id="supplier-addr-postal"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                required
                maxLength={5}
                pattern="\d{5}"
                value={addressForm.postalCode}
                onChange={(e) =>
                  setAddressForm({
                    ...addressForm,
                    postalCode: e.target.value.replace(/\D/g, "").slice(0, 5),
                  })
                }
                className="input-field tabular-nums"
                placeholder="65336"
              />
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Wajib 5 digit kode pos Indonesia untuk hitung ongkir &amp;
            penjemputan kurir.
          </p>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface-container-lowest px-3.5 py-2.5 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={forceDefaultCheckbox ? true : addressForm.isDefault}
              disabled={forceDefaultCheckbox}
              onChange={(e) =>
                setAddressForm({ ...addressForm, isDefault: e.target.checked })
              }
              className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
            />
            <span>Jadikan sebagai alamat penjemputan utama</span>
          </label>

          <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-4 sm:flex-row sm:justify-end sm:gap-3">
            <button
              type="button"
              disabled={isSavingAddress}
              onClick={closeAddressModal}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-sm border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-container-low disabled:opacity-50 sm:w-auto"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSavingAddress}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto"
            >
              {isSavingAddress && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {isSavingAddress
                  ? "Menyimpan..."
                  : editingAddress
                    ? "Simpan Perubahan"
                    : "Tambah Alamat"}
              </span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Dialog Konfirmasi Hapus Alamat */}
      <ConfirmDialog
        isOpen={Boolean(pendingDeleteAddress)}
        onClose={() => setPendingDeleteAddress(null)}
        onConfirm={handleConfirmDeleteAddress}
        title="Hapus Alamat Penjemputan?"
        description={
          pendingDeleteAddress
            ? `Alamat "${pendingDeleteAddress.label}" (${pendingDeleteAddress.city}) akan dihapus permanen. Pastikan masih ada alamat penjemputan aktif lainnya.`
            : ""
        }
        confirmLabel="Hapus Alamat"
        cancelLabel="Batal"
        variant="danger"
        loading={isDeletingAddress}
      />
    </div>
  );
}

export default function SupplierSettingsPage() {
  return (
    <Suspense fallback={<LoadingSpinner message="Memuat pengaturan kebun..." />}>
      <SupplierSettingsContent />
    </Suspense>
  );
}
