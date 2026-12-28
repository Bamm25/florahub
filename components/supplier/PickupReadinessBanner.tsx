"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { SupplierPickupReadiness } from "@/lib/api/supplier";

interface PickupReadinessBannerProps {
  readiness: SupplierPickupReadiness;
  returnTo: string;
}

export default function PickupReadinessBanner({
  readiness,
  returnTo,
}: PickupReadinessBannerProps) {
  if (readiness.isReady) {
    return null;
  }

  const settingsHref = `/supplier/settings?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <section
      role="alert"
      aria-label="Kesiapan alamat penjemputan kebun"
      className="flex flex-col gap-4 rounded-2xl border border-warning/35 bg-warning/10 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"
    >
      <div className="flex min-w-0 items-start gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-warning"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1.5">
          <h2 className="text-sm font-bold text-foreground">
            Alamat penjemputan kebun belum lengkap
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Ongkos kirim otomatis dan pembuatan resi pengiriman belum dapat
            diproses sebelum data berikut dilengkapi:
          </p>
          <ul className="list-disc space-y-0.5 pl-4 text-xs font-medium text-foreground">
            {readiness.missingFields.map((field) => (
              <li key={field}>{field}</li>
            ))}
          </ul>
        </div>
      </div>

      <Link
        href={settingsHref}
        className="inline-flex min-h-10 w-full shrink-0 items-center justify-center rounded-sm bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
      >
        Atur Alamat Kebun
      </Link>
    </section>
  );
}
