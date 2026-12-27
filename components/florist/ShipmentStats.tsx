// Interface data status pengiriman untuk ringkasan statistik
interface Shipment {
  status: string;
}

// Props interface untuk komponen ringkasan statistik pengiriman
interface ShipmentStatsProps {
  shipments: Shipment[];
  paidOrdersCount: number;
}

// Komponen panel metrik ringkasan status pengiriman logistik florist
export default function ShipmentStats({
  shipments,
  paidOrdersCount,
}: ShipmentStatsProps) {
  const totalShipments = Array.isArray(shipments) ? shipments.length : 0;
  const processingCount = Array.isArray(shipments)
    ? shipments.filter((s) => s.status === "PROCESSING" || s.status === "PENDING").length
    : 0;
  const shippedCount = Array.isArray(shipments)
    ? shipments.filter((s) => s.status === "SHIPPED").length
    : 0;

  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-4">
      <div className="min-w-0 border-b border-r border-border p-4 sm:p-5 lg:border-b-0">
        <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
          Total Resi
        </p>
        <p className="mt-2 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
          {totalShipments.toLocaleString("id-ID")}
        </p>
      </div>

      <div
        className={`min-w-0 border-b border-border p-4 sm:p-5 lg:border-b-0 lg:border-r ${
          paidOrdersCount > 0 ? "bg-warning/[0.04]" : ""
        }`}
      >
        <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
          Perlu Resi
        </p>
        <p
          className={`mt-2 text-xl font-bold tracking-tight tabular-nums sm:text-3xl ${
            paidOrdersCount > 0 ? "text-warning" : "text-foreground"
          }`}
        >
          {paidOrdersCount.toLocaleString("id-ID")}
        </p>
      </div>

      <div className="min-w-0 border-r border-border p-4 sm:p-5">
        <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
          Sedang Disiapkan
        </p>
        <p className="mt-2 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
          {processingCount.toLocaleString("id-ID")}
        </p>
      </div>

      <div className="min-w-0 p-4 sm:p-5">
        <p className="break-words text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
          Dalam Perjalanan
        </p>
        <p className="mt-2 text-xl font-bold tracking-tight tabular-nums text-info sm:text-3xl">
          {shippedCount.toLocaleString("id-ID")}
        </p>
      </div>
    </div>
  );
}
