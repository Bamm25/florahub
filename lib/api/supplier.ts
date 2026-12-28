import { fetchJson } from "./client";
import type { TrackingTimelineEvent } from "@/lib/order-tracking-timeline";
import type { SupplierPickupReadiness } from "@/lib/supply-chain/supplier-readiness";

export type { SupplierPickupReadiness };

export interface SupplierAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  fullAddress: string;
  city: string;
  province: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierProfileUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  defaultAddressId: string | null;
}

export interface SupplierProfilePayload {
  user: SupplierProfileUser;
  addresses: SupplierAddress[];
  pickupReadiness: SupplierPickupReadiness;
}

export interface UpdateSupplierProfileInput {
  name: string;
  phone: string;
}

export interface SupplierAddressInput {
  label: string;
  recipientName: string;
  phone: string;
  fullAddress: string;
  city: string;
  province: string;
  postalCode: string;
  latitude?: number | null;
  longitude?: number | null;
  isDefault?: boolean;
}

export type UpdateSupplierAddressInput = Partial<SupplierAddressInput>;

export interface SupplierDashboardData {
  summary: {
    totalRevenue: number;
    totalSales: number;
    stockSold: number;
    activeStocks: number;
    lowStockAlert: number;
    pendingTransactions: number;
    readyToShipCount?: number;
    averageOrderValue: number;
  };
  harvestMetrics: {
    activeAnnouncements: number;
    confirmedPreOrders: number;
    pendingPreOrders?: number;
  };
  charts: {
    monthlyRevenue: Array<{ month: string; revenue: number }>;
    topStocks: Array<{
      id: string;
      name: string;
      variety: string | null;
      image?: string | null;
      pricePerUnit: number;
      quantity: number;
      totalSold: number;
    }>;
  };
  recentSales: Array<StockTransactionItem>;
  pickupReadiness?: SupplierPickupReadiness;
}

export interface StockItem {
  id: string;
  supplierId: string;
  name: string;
  variety: string | null;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  harvestDate: string;
  expiryDate: string | null;
  location: string | null;
  image: string | null;
  isAvailable: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    stockTransactions?: number;
    transactions?: number;
    floristInventories?: number;
  };
}

export type SupplierStockItem = StockItem;

export interface CreateStockInput {
  name: string;
  variety: string;
  unit: string;
  pricePerUnit: number;
  quantity: number;
  image?: string | null;
}

export interface UpdateStockInput {
  name?: string;
  variety?: string;
  unit?: string;
  pricePerUnit?: number;
  quantity?: number;
  image?: string | null;
  isAvailable?: boolean;
}

export interface HarvestAnnouncementItem {
  id: string;
  supplierId: string;
  flowerName: string;
  variety: string | null;
  estimatedQuantity: number;
  pricePerUnit: number;
  harvestDate: string;
  announceDate: string;
  description: string | null;
  location: string | null;
  image: string | null;
  isActive: boolean;
  totalReservedQuantity?: number;
  pendingPreOrderCount?: number;
  readyToShipPreOrderCount?: number;
  committedPreOrderCount?: number;
  transferredToStockQty?: number | null;
  transferredStockId?: string | null;
  transferredAt?: string | null;
  supplier?: {
    id: string;
    name: string;
    email: string;
  };
  _count?: {
    preOrders: number;
  };
  preOrders?: HarvestPreOrderItem[];
}

export interface HarvestPreOrderItem {
  id: string;
  announcementId: string;
  floristId: string;
  quantity: number;
  pricePerUnit: number;
  totalPrice: number;
  status:
    | "PENDING"
    | "CONFIRMED"
    | "DEPOSIT_PAID"
    | "PAID"
    | "SHIPPED"
    | "DELIVERED"
    | "CANCELLED"
    | "EXPIRED";
  notes: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  depositAmount?: number | null;
  depositDeadline?: string | null;
  depositProof?: string | null;
  depositPaidAt?: string | null;
  remainingAmount?: number | null;
  selectedCourier?: string | null;
  selectedService?: string | null;
  quotedShippingCost?: number | null;
  finalProof?: string | null;
  finalPaidAt?: string | null;
  finalDeadline?: string | null;
  courier?: string | null;
  trackingNumber?: string | null;
  biteshipOrderId?: string | null;
  biteshipLabelUrl?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  florist: {
    id: string;
    name: string;
    email: string;
  };
}

export interface CreateHarvestAnnouncementInput {
  flowerName: string;
  variety?: string;
  estimatedQuantity: number;
  pricePerUnit: number;
  harvestDate: string;
  description?: string;
  location?: string;
  image?: string | null;
}

export interface UpdateHarvestAnnouncementInput {
  flowerName?: string;
  variety?: string;
  estimatedQuantity?: number;
  pricePerUnit?: number;
  harvestDate?: string;
  description?: string;
  location?: string;
  image?: string | null;
  isActive?: boolean;
}

export interface StockTransactionItem {
  id: string;
  stockId: string;
  floristId: string;
  quantity: number;
  pricePerUnit: number;
  totalPrice: number;
  selectedCourier?: string | null;
  selectedService?: string | null;
  quotedShippingCost?: number | null;
  status: "PENDING" | "PAID" | "SHIPPED" | "DELIVERED" | "CANCELLED";
  paymentProof: string | null;
  courier?: string | null;
  trackingNumber?: string | null;
  biteshipOrderId?: string | null;
  biteshipLabelUrl?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  stock: {
    id: string;
    name: string;
    variety: string | null;
    unit?: string;
    image?: string | null;
    pricePerUnit: number;
  };
  florist: {
    id: string;
    name: string;
    email: string;
  };
}

export async function getSupplierDashboard(
  signal?: AbortSignal,
): Promise<SupplierDashboardData> {
  const result = await fetchJson<{
    success: boolean;
    data: SupplierDashboardData;
  }>("/api/supplier/dashboard", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data;
}

// daftar stok bunga
export async function getSupplierStocks(
  params?: {
    page?: number;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<{
  stocks: StockItem[];
  lowStockCount: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}> {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", params.page.toString());
  if (params?.limit) query.set("limit", params.limit.toString());

  const queryString = query.toString();
  const url = queryString
    ? `/api/supplier/stocks?${queryString}`
    : "/api/supplier/stocks";

  const result = await fetchJson<{
    success: boolean;
    data: {
      stocks: StockItem[];
      lowStockCount: number;
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
        hasNext: boolean;
        hasPrev: boolean;
      };
    };
  }>(url, {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data;
}

// CRUD supplier stock
export async function createSupplierStock(
  input: CreateStockInput,
): Promise<StockItem> {
  const result = await fetchJson<{ success: boolean; data: StockItem }>(
    "/api/supplier/stocks",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return result.data;
}

// CRUD update supplier stock
export async function updateSupplierStock(
  id: string,
  input: UpdateStockInput,
): Promise<StockItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { stock: StockItem };
  }>(`/api/supplier/stocks/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return result.data.stock;
}

// // CRUD delete supplier stock
export async function deleteSupplierStock(id: string): Promise<void> {
  await fetchJson<{ success: boolean; message: string }>(
    `/api/supplier/stocks/${id}`,
    {
      method: "DELETE",
    },
  );
}

// Mengambil jadwal panen
export async function getSupplierHarvestAnnouncements(
  params?: {
    page?: number;
    limit?: number;
    activeOnly?: boolean;
  },
  signal?: AbortSignal,
): Promise<{
  announcements: HarvestAnnouncementItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}> {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", params.page.toString());
  if (params?.limit) query.set("limit", params.limit.toString());
  if (params?.activeOnly !== undefined) {
    query.set("activeOnly", params.activeOnly ? "true" : "false");
  }
  const queryString = query.toString();
  const url = queryString
    ? `/api/supplier/harvest-announcements?${queryString}`
    : "/api/supplier/harvest-announcements";
  const result = await fetchJson<{
    success: boolean;
    data: {
      announcements: HarvestAnnouncementItem[];
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
        hasNext: boolean;
        hasPrev: boolean;
      };
    };
  }>(url, {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data;
}

// CRUD all jadwal panen
export async function getSupplierHarvestAnnouncementDetail(
  id: string,
): Promise<HarvestAnnouncementItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { announcement: HarvestAnnouncementItem };
  }>(`/api/supplier/harvest-announcements/${id}`, {
    method: "GET",
    cache: "no-store",
  });
  return result.data.announcement;
}

// CRUD add jadwal panen
export async function createHarvestAnnouncement(
  input: CreateHarvestAnnouncementInput,
): Promise<HarvestAnnouncementItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { announcement: HarvestAnnouncementItem };
  }>(`/api/supplier/harvest-announcements`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.data.announcement;
}

// CRUD update jadwal panen
export async function updateHarvestAnnouncement(
  id: string,
  input: UpdateHarvestAnnouncementInput,
): Promise<HarvestAnnouncementItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { announcement: HarvestAnnouncementItem };
  }>(`/api/supplier/harvest-announcements/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return result.data.announcement;
}

// CRUD delete jadwal panen
export async function deleteHarvestAnnouncement(id: string): Promise<void> {
  await fetchJson<{ success: boolean; message: string }>(
    `/api/supplier/harvest-announcements/${id}`,
    {
      method: "DELETE",
    },
  );
}

export interface TransferHarvestToStockInput {
  quantity: number;
  pricePerUnit?: number;
  qcNotes?: string;
}

// Pindahkan sisa hasil panen (setelah QC supplier) ke stok bunga biasa
export async function transferHarvestToStock(
  announcementId: string,
  input: TransferHarvestToStockInput,
): Promise<{
  announcement: HarvestAnnouncementItem;
  stock: StockItem;
  mergedIntoExisting: boolean;
  transferredQuantity: number;
  message?: string;
}> {
  const result = await fetchJson<{
    success: boolean;
    message?: string;
    data: {
      announcement: HarvestAnnouncementItem;
      stock: StockItem;
      mergedIntoExisting: boolean;
      transferredQuantity: number;
    };
  }>(`/api/supplier/harvest-announcements/${announcementId}/transfer-to-stock`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return {
    ...result.data,
    message: result.message,
  };
}

// update status preOrder
export async function updatePreOrderStatus(
  preOrderId: string,
  status: "CONFIRMED" | "CANCELLED",
  cancelReason?: string,
): Promise<HarvestPreOrderItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { preOrder: HarvestPreOrderItem };
  }>(`/api/supplier/preorders/${preOrderId}`, {
    method: "PATCH",
    body: JSON.stringify({
      status,
      cancelReason,
    }),
  });
  return result.data.preOrder;
}

// Request token transaksi Midtrans Snap untuk pembayaran DP 50%
export async function getPreOrderDepositSnapToken(preOrderId: string): Promise<{
  snapToken: string;
  redirectUrl: string;
  depositAmount: number;
  orderId: string;
}> {
  const result = await fetchJson<{
    success: boolean;
    data: {
      snapToken: string;
      redirectUrl: string;
      depositAmount: number;
      orderId: string;
    };
  }>(`/api/florist/preorders/${preOrderId}/pay-deposit`, {
    method: "POST",
  });
  return result.data;
}

// Mengambil tarif kurir B2B saat florist hendak melunasi pre-order
export async function getPreOrderShippingRates(
  preOrderId: string,
): Promise<{
  rates: SupplierBiteshipRate[];
  cheapest: SupplierBiteshipRate;
  weightInGrams: number;
  origin: { city: string; postalCode: string };
  destination: { city: string; postalCode: string };
}> {
  const result = await fetchJson<{
    success: boolean;
    data: {
      rates: SupplierBiteshipRate[];
      cheapest: SupplierBiteshipRate;
      weightInGrams: number;
      origin: { city: string; postalCode: string };
      destination: { city: string; postalCode: string };
    };
  }>(`/api/florist/preorders/${preOrderId}/rates`, {
    method: "POST",
  });
  return result.data;
}

// Request token transaksi Midtrans Snap untuk pelunasan pre-order
export async function getPreOrderFinalSnapToken(
  preOrderId: string,
  shipping?: { courier: string; service: string },
): Promise<{
  snapToken: string;
  redirectUrl: string;
  remainingAmount: number;
  shippingCost?: number;
  totalAmount?: number;
  orderId: string;
}> {
  const result = await fetchJson<{
    success: boolean;
    data: {
      snapToken: string;
      redirectUrl: string;
      remainingAmount: number;
      shippingCost?: number;
      totalAmount?: number;
      orderId: string;
    };
  }>(`/api/florist/preorders/${preOrderId}/pay-final`, {
    method: "POST",
    body: shipping ? JSON.stringify(shipping) : undefined,
  });
  return result.data;
}

// Sinkronisasi status DEPOSIT_PAID setelah pembayaran Midtrans Snap sukses atau cek status manual
export async function confirmPreOrderDepositMidtrans(
  preOrderId: string,
  transactionId?: string,
): Promise<HarvestPreOrderItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { preOrder: HarvestPreOrderItem };
  }>(`/api/florist/preorders/${preOrderId}/confirm-deposit-midtrans`, {
    method: "PATCH",
    body: JSON.stringify(transactionId ? { transactionId } : {}),
  });
  return result.data.preOrder;
}

// Sinkronisasi status PAID setelah pelunasan Midtrans Snap sukses atau cek status manual
export async function confirmPreOrderFinalMidtrans(
  preOrderId: string,
  transactionId?: string,
): Promise<HarvestPreOrderItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { preOrder: HarvestPreOrderItem };
  }>(`/api/florist/preorders/${preOrderId}/confirm-final-midtrans`, {
    method: "PATCH",
    body: JSON.stringify(transactionId ? { transactionId } : {}),
  });
  return result.data.preOrder;
}

// Florist mengonfirmasi penerimaan bunga panen
export async function receivePreOrder(
  preOrderId: string,
): Promise<HarvestPreOrderItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { preOrder: HarvestPreOrderItem };
  }>(`/api/florist/preorders/${preOrderId}/receive`, {
    method: "PATCH",
  });
  return result.data.preOrder;
}

// riwayat transaksi penjualan stok
export async function getSupplierSales(
  params?: {
    page?: number;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<StockTransactionItem[]> {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", params.page.toString());
  if (params?.limit) query.set("limit", params.limit.toString());
  const queryString = query.toString();
  const url = queryString
    ? `/api/supplier/sales?${queryString}`
    : "/api/supplier/sales";

  const result = await fetchJson<{
    success: boolean;
    data: StockTransactionItem[];
  }>(url, {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data;
}

// Ambil seluruh halaman riwayat transaksi penjualan supplier
export async function getAllSupplierSales(
  signal?: AbortSignal,
): Promise<StockTransactionItem[]> {
  const results: StockTransactionItem[] = [];
  for (let page = 1; page <= 100; page++) {
    const result = await fetchJson<{
      success: boolean;
      data: StockTransactionItem[];
      pagination?: { hasNext?: boolean; totalPages?: number };
    }>(`/api/supplier/sales?page=${page}&limit=100`, {
      method: "GET",
      cache: "no-store",
      signal,
    });
    results.push(...result.data);
    if (
      !result.pagination?.hasNext &&
      page >= (result.pagination?.totalPages ?? 1)
    ) {
      break;
    }
  }
  return results;
}

// Interface pengiriman terpadu supplier
export interface SupplierUnifiedShipment {
  id: string;
  orderType: "PREORDER" | "DIRECT_SALE";
  orderId: string;
  orderNumber: string;
  courier: string;
  service: string | null;
  trackingNumber: string | null;
  status: string;
  shippingCost: number;
  weight: number;
  biteshipOrderId: string | null;
  biteshipLabelUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt?: string;
  itemName: string;
  totalAmount: number;
  recipient: {
    name: string;
    email: string;
    phone: string;
    address: string;
  };
}

export interface SupplierReadyToShipOrder {
  id: string;
  orderType: "PREORDER" | "DIRECT_SALE";
  orderNumber: string;
  totalAmount: number;
  selectedCourier?: string | null;
  selectedService?: string | null;
  quotedShippingCost?: number | null;
  quantity: number;
  unit?: string;
  itemName: string;
  weight: number;
  buyer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    postalCode: string;
  };
}

export interface SupplierBiteshipRate {
  courier: {
    code: string;
    name: string;
    service_name: string;
    service_code: string;
  };
  price: number;
  estimated_days: string;
  rate_id: string;
  rate_name: string;
}

// Mengambil daftar seluruh pengiriman supplier
export async function getSupplierShipments(
  statusFilter?: string,
  signal?: AbortSignal,
): Promise<SupplierUnifiedShipment[]> {
  const url =
    statusFilter && statusFilter !== "ALL"
      ? `/api/supplier/shipments?status=${statusFilter}`
      : "/api/supplier/shipments";

  const result = await fetchJson<{
    success: boolean;
    data: { shipments: SupplierUnifiedShipment[] };
  }>(url, {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data.shipments;
}

// Mengambil pesanan berstatus PAID yang siap dibuatkan resi shipment
export async function getSupplierReadyToShipOrders(
  signal?: AbortSignal,
): Promise<SupplierReadyToShipOrder[]> {
  const result = await fetchJson<{
    success: boolean;
    data: { orders: SupplierReadyToShipOrder[] };
  }>("/api/supplier/shipments/ready-to-ship", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data.orders;
}

export interface SupplierLockedCourier {
  courier: string;
  service: string;
  shippingCost: number;
}

// Mengambil tarif kurir Biteship real-time beserta metadata kurir terkunci
export async function getSupplierBiteshipRateQuote(
  orderType: "PREORDER" | "DIRECT_SALE",
  orderId: string,
): Promise<{
  rates: SupplierBiteshipRate[];
  lockedCourier: SupplierLockedCourier | null;
  message?: string;
}> {
  const result = await fetchJson<{
    success: boolean;
    message?: string;
    data: {
      rates: SupplierBiteshipRate[];
      lockedCourier?: SupplierLockedCourier | null;
    };
  }>("/api/supplier/shipments/rates", {
    method: "POST",
    body: JSON.stringify({ orderType, orderId }),
  });
  return {
    rates: result.data.rates,
    lockedCourier: result.data.lockedCourier ?? null,
    message: result.message,
  };
}

// Mengambil tarif kurir Biteship real-time
export async function getSupplierBiteshipRates(
  orderType: "PREORDER" | "DIRECT_SALE",
  orderId: string,
): Promise<SupplierBiteshipRate[]> {
  const quote = await getSupplierBiteshipRateQuote(orderType, orderId);
  return quote.rates;
}

// Membuat pengiriman otomatis Biteship & menerbitkan nomor resi
export async function autoCreateSupplierShipment(payload: {
  orderType: "PREORDER" | "DIRECT_SALE";
  orderId: string;
  courierCompany: string;
  courierType: string;
}): Promise<{
  biteshipOrderId: string;
  trackingNumber: string;
  courier: string;
  service: string;
  shippingCost: number;
  labelUrl: string | null;
}> {
  const result = await fetchJson<{
    success: boolean;
    data: {
      biteshipOrderId: string;
      trackingNumber: string;
      courier: string;
      service: string;
      shippingCost: number;
      labelUrl: string | null;
    };
  }>("/api/supplier/shipments/auto-create", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return result.data;
}

export interface SupplierShipmentTrackingResponse {
  status: string;
  orderStatus?: string;
  courier?: {
    company?: string;
    waybill_id?: string | null;
    link?: string | null;
  };
  timeline?: TrackingTimelineEvent[];
  history: Array<{
    note?: string;
    status?: string;
    statusTitle?: string;
    updated_at?: string;
    date?: string;
    dateStr?: string;
    timeStr?: string;
    location?: string;
    isCancelled?: boolean;
  }>;
  link?: string | null;
  route?: {
    senderName: string;
    senderLocation: string | null;
    recipientName: string;
    recipientLocation: string | null;
  };
  timestamps?: {
    createdAt: string;
    shippedAt: string | null;
    deliveredAt: string | null;
  };
}

// Melacak pengiriman kurir
export async function trackSupplierShipment(
  shipmentId: string,
  signal?: AbortSignal,
): Promise<SupplierShipmentTrackingResponse> {
  const result = await fetchJson<{
    success: boolean;
    data: { tracking: SupplierShipmentTrackingResponse };
  }>(`/api/supplier/shipments/${shipmentId}/track`, {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data.tracking;
}

// Mengambil label cetak thermal AWB Biteship
export async function getSupplierShipmentLabel(
  shipmentId: string,
): Promise<string | null> {
  const result = await fetchJson<{
    success: boolean;
    data: { labelUrl: string | null };
  }>(`/api/supplier/shipments/${shipmentId}/label`, {
    method: "GET",
    cache: "no-store",
  });
  return result.data.labelUrl;
}

// Interface pasokan bunga supplier untuk katalog florist
export interface SupplierMarketplaceStock {
  id: string;
  name: string;
  variety: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  harvestDate: string | null;
  location: string;
  image: string | null;
  supplier: {
    id: string;
    name: string;
    email: string;
    city: string;
    province: string;
  };
}

// Mengambil katalog stok bunga langsung dari semua supplier mitra untuk florist
export async function getSupplierStocksMarketplace(
  params?: {
    search?: string;
    variety?: string;
    page?: number;
  },
  signal?: AbortSignal,
): Promise<{ stocks: SupplierMarketplaceStock[]; total: number }> {
  if (params?.page) {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.variety && params.variety !== "ALL")
      query.set("variety", params.variety);
    query.set("page", params.page.toString());
    query.set("limit", "50");
    const url = `/api/florist/supplier-stocks?${query.toString()}`;
    const result = await fetchJson<{
      success: boolean;
      data: { stocks: SupplierMarketplaceStock[]; pagination: { total: number } };
    }>(url, { method: "GET", cache: "no-store", signal });
    return { stocks: result.data.stocks, total: result.data.pagination.total };
  }

  const allStocks: SupplierMarketplaceStock[] = [];
  let total = 0;
  for (let page = 1; page <= 20; page++) {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.variety && params.variety !== "ALL")
      query.set("variety", params.variety);
    query.set("page", page.toString());
    query.set("limit", "50");
    const result = await fetchJson<{
      success: boolean;
      data: {
        stocks: SupplierMarketplaceStock[];
        pagination: { total: number; hasNext?: boolean; totalPages?: number };
      };
    }>(`/api/florist/supplier-stocks?${query.toString()}`, {
      method: "GET",
      cache: "no-store",
      signal,
    });
    allStocks.push(...result.data.stocks);
    total = result.data.pagination.total;
    if (
      !result.data.pagination.hasNext &&
      page >= (result.data.pagination.totalPages ?? 1)
    ) {
      break;
    }
  }
  return { stocks: allStocks, total };
}

// Florist membeli stok bunga langsung dari supplier
// Menghitung tarif kurir B2B dari kebun supplier ke toko florist sebelum checkout stok langsung
export async function getDirectPurchaseShippingRates(
  stockId: string,
  quantity: number,
): Promise<{
  rates: SupplierBiteshipRate[];
  cheapest: SupplierBiteshipRate;
  weightInGrams: number;
  origin: { city: string; postalCode: string };
  destination: { city: string; postalCode: string };
}> {
  const result = await fetchJson<{
    success: boolean;
    data: {
      rates: SupplierBiteshipRate[];
      cheapest: SupplierBiteshipRate;
      weightInGrams: number;
      origin: { city: string; postalCode: string };
      destination: { city: string; postalCode: string };
    };
  }>("/api/florist/purchase/rates", {
    method: "POST",
    body: JSON.stringify({ stockId, quantity }),
  });
  return result.data;
}

export async function purchaseSupplierStock(
  stockId: string,
  quantity: number,
  shipping?: { courier: string; service: string },
): Promise<StockTransactionItem> {
  const result = await fetchJson<{ success: boolean; data: StockTransactionItem }>(
    "/api/florist/purchase",
    {
      method: "POST",
      body: JSON.stringify({
        stockId,
        quantity,
        courier: shipping?.courier,
        service: shipping?.service,
      }),
    },
  );
  return result.data;
}

// Hanya webhook Midtrans yang boleh mengubah status pembayaran; Snap success bukan bukti settlement.
export async function getDirectSaleSnapToken(transactionId: string): Promise<{ snapToken: string; redirectUrl?: string }> {
  const result = await fetchJson<{ success: boolean; data: { snapToken: string; redirectUrl?: string } }>(
    `/api/florist/purchase/${transactionId}/pay-midtrans`, { method: "POST" },
  );
  return result.data;
}

export interface FloristStockPurchase extends StockTransactionItem {
  stock: StockTransactionItem["stock"] & { unit?: string; supplier: { id: string; name: string; email: string } };
}

export async function getFloristStockPurchases(
  signal?: AbortSignal,
): Promise<FloristStockPurchase[]> {
  const result = await fetchJson<{ success: boolean; data: { transactions: FloristStockPurchase[] } }>(
    "/api/florist/purchase?limit=100", { method: "GET", cache: "no-store", signal },
  );
  return result.data.transactions;
}

// Verifikasi dan sinkronisasi pembayaran Midtrans untuk pembelian pasokan langsung
export async function confirmDirectPurchaseMidtrans(
  transactionId: string,
  queryId?: string,
): Promise<StockTransactionItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { transaction: StockTransactionItem };
  }>(`/api/florist/purchase/${transactionId}/confirm-midtrans`, {
    method: "PATCH",
    body: JSON.stringify({ transactionId: queryId }),
  });
  return result.data.transaction;
}

// Florist mengonfirmasi penerimaan pasokan bunga langsung yang dikirim via Biteship
export async function receiveDirectPurchase(
  transactionId: string,
): Promise<StockTransactionItem> {
  const result = await fetchJson<{
    success: boolean;
    data: { transaction: StockTransactionItem };
  }>(`/api/florist/purchase/${transactionId}/receive`, {
    method: "PATCH",
  });
  return result.data.transaction;
}

// Simulasi perubahan status kurir Biteship (Sandbox / Testing)
export async function simulateShipmentStatus(
  shipmentId: string,
  status: "SHIPPED" | "DELIVERED",
): Promise<{ status: string }> {
  const result = await fetchJson<{ success: boolean; data: { status: string } }>(
    `/api/supplier/shipments/${shipmentId}/simulate-status`,
    {
      method: "POST",
      body: JSON.stringify({ status }),
    },
  );
  return result.data;
}

// Supplier mengonfirmasi paket telah diserahkan ke kurir (PAID -> SHIPPED)
export async function confirmSupplierShipmentHandover(
  shipmentId: string,
): Promise<{ status: string; shippedAt?: string }> {
  const result = await fetchJson<{
    success: boolean;
    data: { status: string; shippedAt?: string };
  }>(`/api/supplier/shipments/${shipmentId}/handover`, {
    method: "POST",
  });
  return result.data;
}

// Mengambil profil kebun supplier, daftar alamat penjemputan, dan status kesiapan pickup
export async function getSupplierProfile(
  signal?: AbortSignal,
): Promise<SupplierProfilePayload> {
  const result = await fetchJson<{
    success: boolean;
    data: SupplierProfilePayload;
  }>("/api/supplier/profile", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  return result.data;
}

// Memperbarui nama kebun dan nomor telepon kontak supplier
export async function updateSupplierProfile(
  input: UpdateSupplierProfileInput,
): Promise<SupplierProfilePayload> {
  const result = await fetchJson<{
    success: boolean;
    data: SupplierProfilePayload;
  }>("/api/supplier/profile", {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return result.data;
}

// Menambahkan alamat penjemputan kebun baru
export async function createSupplierAddress(
  input: SupplierAddressInput,
): Promise<SupplierAddress> {
  const result = await fetchJson<{
    success: boolean;
    data: { address: SupplierAddress };
  }>("/api/supplier/addresses", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.data.address;
}

// Memperbarui alamat penjemputan kebun (termasuk menjadikannya alamat utama)
export async function updateSupplierAddress(
  id: string,
  input: UpdateSupplierAddressInput,
): Promise<SupplierAddress> {
  const result = await fetchJson<{
    success: boolean;
    data: { address: SupplierAddress };
  }>(`/api/supplier/addresses/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return result.data.address;
}

// Menghapus alamat penjemputan kebun
export async function deleteSupplierAddress(id: string): Promise<void> {
  await fetchJson<{ success: boolean; message: string }>(
    `/api/supplier/addresses/${id}`,
    {
      method: "DELETE",
    },
  );
}

