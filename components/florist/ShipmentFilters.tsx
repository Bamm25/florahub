import SearchInput from "@/components/ui/SearchInput";

// Props interface untuk komponen filter status dan pencarian pengiriman
interface ShipmentFiltersProps {
  statusFilter: string;
  onStatusChange: (value: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
}

// Opsi pilihan status pengiriman logistik florist
const statusOptions = [
  { value: "ALL", label: "Semua Status" },
  { value: "PENDING", label: "Menunggu" },
  { value: "PROCESSING", label: "Diproses" },
  { value: "SHIPPED", label: "Dikirim" },
  { value: "DELIVERED", label: "Terkirim" },
  { value: "CANCELLED", label: "Dibatalkan" },
];

// Komponen toolbar pencarian dan filter status pengiriman florist
export default function ShipmentFilters({
  statusFilter,
  onStatusChange,
  searchQuery,
  onSearchChange,
}: ShipmentFiltersProps) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center lg:flex-1 lg:justify-end">
      <select
        value={statusFilter}
        onChange={(e) => onStatusChange(e.target.value)}
        aria-label="Filter status pengiriman"
        className="input-field min-h-10 w-full shrink-0 sm:w-48"
      >
        {statusOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <SearchInput
        value={searchQuery}
        onChange={onSearchChange}
        placeholder="Cari no. pesanan, kurir, resi, atau customer..."
        className="w-full min-w-0 flex-1 lg:max-w-md"
      />
    </div>
  );
}
