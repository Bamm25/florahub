#!/usr/bin/env node
/**
 * Generator dokumentasi OpenAPI 3.0.3 & Markdown FloraHub
 * Memindai route.ts (app/api), Zod schemas (lib/validations/schemas.ts),
 * model domain Prisma, koleksi Postman, dan sample respons nyata.
 *
 * Jalankan dari root repo:
 *   node --import tsx scripts/generate-api-docs.mjs [path-live-samples.json]
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const API_DIR = path.join(ROOT, "app", "api");
const POSTMAN_DIR = path.join(ROOT, "postman", "collections", "Florahub");
const OUT_DIR = path.join(ROOT, "docs", "api");

const require = createRequire(path.join(ROOT, "package.json"));
const yaml = require("js-yaml");
const z = await import("zod");
const zodSchemasModule = await import(
  pathToFileURL(path.join(ROOT, "lib", "validations", "schemas.ts")).href
);

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, predicate, out);
    else if (predicate(full)) out.push(full);
  }
  return out;
}

function toOpenApiPath(routeFile) {
  const rel = path.relative(path.join(ROOT, "app"), path.dirname(routeFile));
  const segs = rel.split(path.sep).map((seg) => {
    const catchAll = seg.match(/^\[\.\.\.(.+)\]$/);
    if (catchAll) return `{${catchAll[1]}}`;
    const dyn = seg.match(/^\[(.+)\]$/);
    if (dyn) return `{${dyn[1]}}`;
    return seg;
  });
  return "/" + segs.join("/");
}

function toNextPath(routeFile) {
  const rel = path.relative(path.join(ROOT, "app"), path.dirname(routeFile));
  return "/" + rel.split(path.sep).join("/");
}

function resolveRateLimitTier(method, openApiPath) {
  if (openApiPath.startsWith("/api/webhook/") || openApiPath.startsWith("/api/cron/")) {
    return "EXEMPT (tidak dibatasi)";
  }
  const m = method.toUpperCase();
  if (openApiPath.startsWith("/api/auth/")) {
    return m === "GET" || m === "HEAD" ? "READ (120 req/menit)" : "AUTH (10 req/menit)";
  }
  if (openApiPath === "/api/upload" || openApiPath.startsWith("/api/upload/")) {
    return "UPLOAD (30 req/menit)";
  }
  return m === "GET" || m === "HEAD" ? "READ (120 req/menit)" : "MUTATION (60 req/menit)";
}

function classifyEndpointKind(nextPath) {
  if (nextPath.startsWith("/api/webhook/")) return "WEBHOOK";
  if (nextPath.startsWith("/api/cron/")) return "CRON";
  if (nextPath.includes("[...notFound]")) return "CATCH_ALL_NOT_FOUND";
  if (nextPath.includes("[...nextauth]")) return "NEXTAUTH_HANDLER";
  return "BUSINESS";
}

function resolveTag(group, kind) {
  if (kind === "WEBHOOK" || kind === "CRON" || kind === "CATCH_ALL_NOT_FOUND") {
    return "Webhooks & System";
  }
  if (kind === "NEXTAUTH_HANDLER" || group === "auth") return "Authentication";
  if (group === "products" || group === "categories") return "Catalog & Products";
  if (group === "customer") return "Customer";
  if (group === "florist") return "Florist";
  if (group === "supplier") return "Supplier";
  if (group === "admin") return "Admin";
  if (group === "notifications") return "Notifications";
  if (group === "upload") return "Media Upload";
  return "Webhooks & System";
}

const ORDERED_TAGS = [
  { name: "Authentication", description: "Registrasi akun, login berbasis NextAuth/JWT RFC 7519, dan pemulihan kata sandi." },
  { name: "Catalog & Products", description: "Katalog produk publik, detail slug, ulasan pelanggan, dan manajemen kategori bunga." },
  { name: "Customer", description: "Alamat pengiriman, validasi kupon, checkout pesanan, pembayaran Midtrans, dan profil pelanggan." },
  { name: "Florist", description: "Manajemen katalog florist, resep BOM komponen, inventori bahan baku, pesanan, pre-order panen, dan pengiriman." },
  { name: "Supplier", description: "Dashboard supplier, pengumuman panen, stok bunga segar, pre-order B2B, penjualan, dan pengiriman." },
  { name: "Admin", description: "Statistik platform, manajemen pengguna, kupon promo, monitoring pesanan & rantai pasok, serta audit log." },
  { name: "Notifications", description: "Notifikasi in-app untuk seluruh peran pengguna terautentikasi." },
  { name: "Media Upload", description: "Unggah gambar tervalidasi (magic bytes JPG/PNG/WebP/GIF) ke Cloudflare R2." },
  { name: "Webhooks & System", description: "Callback pembayaran Midtrans, webhook pengiriman Biteship, penjadwalan cron, dan handler fallback 404." },
];

// Contoh entitas domain FloraHub yang akurat sesuai prisma/schema.prisma
const DOMAIN_EXAMPLES = {
  pagination: { page: 1, limit: 20, total: 50, totalPages: 3, hasNext: true, hasPrev: false },
  user: {
    id: "cm0user000000000000000001",
    name: "Siti Rahmawati",
    email: "siti.rahmawati@florahub.biz.id",
    role: "CUSTOMER",
    phone: "081234567890",
    isActive: true,
    createdAt: "2026-12-03T13:30:00.000Z",
  },
  address: {
    id: "cm0addr000000000000000001",
    userId: "cm0user000000000000000001",
    label: "Rumah",
    recipientName: "Siti Rahmawati",
    phone: "081234567890",
    fullAddress: "Jl. Raya Darmo No. 45, Wonokromo",
    city: "Surabaya",
    province: "Jawa Timur",
    postalCode: "60241",
    latitude: -7.289166,
    longitude: 112.734398,
    isDefault: true,
  },
  category: {
    id: "cmx7led8m0016tkk3fhnb1kts",
    name: "Buket Campuran",
    slug: "buket-campuran",
    description: "Rangkaian buket berbagai jenis bunga segar",
    image: "https://pub-cad9cf27a16343a082a40d457060315a.r2.dev/products/catalog-v3/buket-wisuda-rose-gold-elegant.jpg",
    isActive: true,
    createdAt: "2026-12-03T13:30:32.710Z",
  },
  product: {
    id: "cmx7lek12006ktkk3kjzr93hb",
    name: "Buket Wisuda Mawar dan Lily Jember",
    slug: "buket-wisuda-mawar-dan-lily-jember",
    description: "Buket wisuda mawar dan lily segar pilihan. Cocok untuk kelulusan dan perayaan.",
    price: 395000,
    stock: 8,
    image: "https://pub-cad9cf27a16343a082a40d457060315a.r2.dev/products/catalog-v3/buket-wisuda-mawar-dan-lily-jember.jpg",
    images: ["https://pub-cad9cf27a16343a082a40d457060315a.r2.dev/products/catalog-v3/buket-wisuda-mawar-dan-lily-jember.jpg"],
    categoryId: "cmx7led8m0016tkk3fhnb1kts",
    floristId: "cmx7lec4e000atkk36ak902i9",
    isActive: true,
    isFeatured: false,
    weight: 700,
    createdAt: "2026-12-03T13:30:41.510Z",
  },
  review: {
    id: "cm0revw000000000000000001",
    productId: "cmx7lek12006ktkk3kjzr93hb",
    userId: "cm0user000000000000000001",
    rating: 5,
    comment: "Bunganya masih sangat segar, pengiriman cepat dan rapi.",
    isVerified: true,
    createdAt: "2026-12-10T09:15:00.000Z",
  },
  coupon: {
    id: "cm0coup000000000000000001",
    code: "FLORA15",
    name: "Diskon Musim Semi 15%",
    description: "Potongan 15% untuk pembelian minimal Rp 200.000",
    type: "PERCENTAGE",
    value: 15,
    minPurchase: 200000,
    maxDiscount: 75000,
    validFrom: "2026-11-01T00:00:00.000Z",
    validUntil: "2027-12-31T23:59:59.000Z",
    usageLimit: 100,
    usagePerUser: 1,
    isActive: true,
  },
  order: {
    id: "cm0ordr000000000000000001",
    orderNumber: "ORD-20261218-0001",
    userId: "cm0user000000000000000001",
    subtotal: 395000,
    shippingCost: 15000,
    shippingCourier: "jne",
    shippingService: "reg",
    discount: 0,
    totalAmount: 410000,
    status: "PENDING",
    isPreorder: false,
    createdAt: "2026-12-18T04:00:00.000Z",
  },
  payment: {
    id: "cm0paym000000000000000001",
    orderId: "cm0ordr000000000000000001",
    amount: 410000,
    method: "MIDTRANS_SNAP",
    status: "PENDING",
    snapToken: "<MIDTRANS_SNAP_TOKEN>",
    paymentUrl: "https://app.sandbox.midtrans.com/snap/v4/redirection/example",
    expiryTime: "2026-12-19T04:00:00.000Z",
  },
  shipment: {
    id: "cm0ship000000000000000001",
    orderId: "cm0ordr000000000000000001",
    courier: "jne",
    service: "reg",
    trackingNumber: "JNE1234567890ID",
    status: "SHIPPED",
    shippingCost: 15000,
    weight: 700,
    shippedAt: "2026-12-18T06:00:00.000Z",
  },
  stock: {
    id: "cm0stck000000000000000001",
    supplierId: "cm0supp000000000000000001",
    name: "Mawar Merah Semi Holland",
    variety: "Red Naomi",
    quantity: 250,
    unit: "tangkai",
    pricePerUnit: 6500,
    harvestDate: "2026-12-17T00:00:00.000Z",
    location: "Batu, Malang",
    isAvailable: true,
  },
  stockTransaction: {
    id: "cm0stx0000000000000000001",
    stockId: "cm0stck000000000000000001",
    floristId: "cmx7lec4e000atkk36ak902i9",
    quantity: 50,
    pricePerUnit: 6500,
    totalPrice: 325000,
    selectedCourier: "sicepat",
    selectedService: "reg",
    quotedShippingCost: 30000,
    status: "PAID",
    courier: "SICEPAT",
    service: "reg",
    shippingCost: 30000,
  },
  harvestAnnouncement: {
    id: "cm0harv000000000000000001",
    supplierId: "cm0supp000000000000000001",
    flowerName: "Lily Casablanca",
    variety: "White Oriental",
    estimatedQuantity: 300,
    pricePerUnit: 12000,
    harvestDate: "2026-12-28T00:00:00.000Z",
    location: "Bandungan, Semarang",
    isActive: true,
  },
  harvestPreOrder: {
    id: "cm0preo000000000000000001",
    announcementId: "cm0harv000000000000000001",
    floristId: "cmx7lec4e000atkk36ak902i9",
    quantity: 40,
    pricePerUnit: 12000,
    totalPrice: 480000,
    depositAmount: 240000,
    remainingAmount: 240000,
    selectedCourier: "jne",
    selectedService: "jtr",
    quotedShippingCost: 50000,
    status: "CONFIRMED",
  },
  inventory: {
    id: "cm0invt000000000000000001",
    floristId: "cmx7lec4e000atkk36ak902i9",
    stockId: "cm0stck000000000000000001",
    quantity: 80,
    minThreshold: 20,
    location: "Chiller A1",
    lastRestockDate: "2026-12-17T08:00:00.000Z",
  },
  productComponent: {
    id: "cm0comp000000000000000001",
    productId: "cmx7lek12006ktkk3kjzr93hb",
    inventoryId: "cm0invt000000000000000001",
    quantity: 10,
  },
  notification: {
    id: "cm0notf000000000000000001",
    userId: "cm0user000000000000000001",
    title: "Pesanan Dikonfirmasi",
    message: "Pesanan ORD-20261218-0001 sedang diproses oleh florist.",
    type: "ORDER",
    link: "/orders/cm0ordr000000000000000001",
    isRead: false,
    createdAt: "2026-12-18T05:00:00.000Z",
  },
  auditLog: {
    id: "cm0audt000000000000000001",
    userId: "cm0user000000000000000001",
    action: "READ",
    entity: "Product",
    method: "GET",
    path: "/api/products",
    statusCode: 200,
    isSuccess: true,
    durationMs: 42,
    actorRole: "CUSTOMER",
    createdAt: "2026-12-18T05:45:32.704Z",
  },
  floristProfile: {
    id: "cm0fpro000000000000000001",
    userId: "cmx7lec4e000atkk36ak902i9",
    shopName: "Puspa Arum Florist",
    shopDescription: "Florist spesialis buket wisuda, pernikahan, dan standing flower.",
    logo: "https://pub-cad9cf27a16343a082a40d457060315a.r2.dev/logos/puspa-arum.jpg",
    isActive: true,
  },
  shippingRate: {
    courier: "jne",
    courierName: "JNE",
    service: "reg",
    serviceName: "Reguler",
    price: 15000,
    estimatedDays: "2-3 hari",
  },
};

function inferDomainEntity(openApiPath) {
  if (openApiPath.includes("audit-logs")) return { singular: "auditLog", plural: "logs", item: DOMAIN_EXAMPLES.auditLog };
  if (openApiPath.includes("coupons")) return { singular: "coupon", plural: "coupons", item: DOMAIN_EXAMPLES.coupon };
  if (openApiPath.includes("addresses")) return { singular: "address", plural: "items", item: DOMAIN_EXAMPLES.address };
  if (openApiPath.includes("categories")) return { singular: "category", plural: "categories", item: DOMAIN_EXAMPLES.category };
  if (openApiPath.includes("reviews")) return { singular: "review", plural: "reviews", item: DOMAIN_EXAMPLES.review };
  if (openApiPath.includes("components")) return { singular: "component", plural: "components", item: DOMAIN_EXAMPLES.productComponent };
  if (openApiPath.includes("inventory") || openApiPath.includes("raw-materials")) return { singular: "inventory", plural: "inventory", item: DOMAIN_EXAMPLES.inventory };
  if (openApiPath.includes("harvest-announcements") || openApiPath.includes("harvest")) return { singular: "announcement", plural: "announcements", item: DOMAIN_EXAMPLES.harvestAnnouncement };
  if (openApiPath.includes("preorders")) return { singular: "preOrder", plural: "preOrders", item: DOMAIN_EXAMPLES.harvestPreOrder };
  if (openApiPath.includes("stocks") || openApiPath.includes("supplier-stocks")) return { singular: "stock", plural: "stocks", item: DOMAIN_EXAMPLES.stock };
  if (openApiPath.includes("sales") || openApiPath.includes("purchases")) return { singular: "transaction", plural: "transactions", item: DOMAIN_EXAMPLES.stockTransaction };
  if (openApiPath.includes("shipments") && openApiPath.includes("rates")) return { singular: "rates", plural: "rates", item: DOMAIN_EXAMPLES.shippingRate };
  if (openApiPath.includes("shipments")) return { singular: "shipment", plural: "shipments", item: DOMAIN_EXAMPLES.shipment };
  if (openApiPath.includes("payments") || openApiPath.includes("pay")) return { singular: "payment", plural: "payments", item: DOMAIN_EXAMPLES.payment };
  if (openApiPath.includes("orders") || openApiPath.includes("checkout")) return { singular: "order", plural: "orders", item: DOMAIN_EXAMPLES.order };
  if (openApiPath.includes("notifications")) return { singular: "notification", plural: "notifications", item: DOMAIN_EXAMPLES.notification };
  if (openApiPath.includes("profile") && openApiPath.includes("florist")) return { singular: "profile", plural: "profiles", item: DOMAIN_EXAMPLES.floristProfile };
  if (openApiPath.includes("users") || openApiPath.includes("profile")) return { singular: "user", plural: "users", item: DOMAIN_EXAMPLES.user };
  if (openApiPath.includes("products")) return { singular: "product", plural: "products", item: DOMAIN_EXAMPLES.product };
  if (openApiPath.includes("upload")) return { singular: "upload", plural: "uploads", item: { url: "https://pub-cad9cf27a16343a082a40d457060315a.r2.dev/uploads/example.webp", key: "uploads/example.webp", mimeType: "image/webp", size: 84210 } };
  return { singular: "item", plural: "items", item: { id: "cm0item000000000000000001" } };
}

function redactSecretsInText(text) {
  if (typeof text !== "string") return text;
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer <JWT_TOKEN>")
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "<JWT_TOKEN>");
}

function redactJsonValue(val) {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map(redactJsonValue);
  if (typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (/password/i.test(k) && typeof v === "string") {
        out[k] = "SecurePass123!";
      } else if (/secret|token|signature|apikey|api_key/i.test(k) && typeof v === "string" && !v.startsWith("{{")) {
        out[k] = `<${k.toUpperCase()}>`;
      } else {
        out[k] = redactJsonValue(v);
      }
    }
    return out;
  }
  return typeof val === "string" ? redactSecretsInText(val) : val;
}

function stripJsonSchemaMeta(schema) {
  if (!schema || typeof schema !== "object") return schema;
  if (Array.isArray(schema)) return schema.map(stripJsonSchemaMeta);
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === "$schema" || k === "additionalProperties" && v === false) continue;
    if (k === "exclusiveMinimum" && typeof v === "number") {
      out.minimum = v;
      continue;
    }
    if (k === "exclusiveMaximum" && typeof v === "number") {
      out.maximum = v;
      continue;
    }
    out[k] = stripJsonSchemaMeta(v);
  }
  return out;
}

// Rantai ID demo nyata yang saling terhubung: Supplier (supplier@shop.com) -> Florist (florist@shop.com) -> Customer (dewi@test.com)
const DEMO_CHAIN = {
  supplierId: "cmx7lebzc0004tkk3r5v4poge",
  floristId: "cmx7lebwu0001tkk375210814",
  customerId: "cmx7lec110006tkk3uz3dszex",
  stockId: "cmx7ledfj001dtkk3vpj1pjcw",
  announcementId: "cmx7lefpe002rtkk3vmonndag",
  inventoryId: "cmx7lem65007atkk3c2gxzsrq",
  productId: "cmx7lei210058tkk37bcw27qp",
  categoryId: "cmx7led4f0011tkk30g26xa6r",
  componentId: "cmx7lek1w006ltkk39eoqqt9v",
  addressId: "cmx7leckb000ltkk3p8coiwns",
  pendingOrderId: "cmx7leox6009gtkk3ka3zynsl",
  orderItemProductId: "cmx7lei6x005dtkk3uchjg90g",
  deliveredOrderId: "cmx7lep9b009otkk3amg2zqqb",
  shipmentId: "cmx7lepbj009stkk36k3t7gwv",
  couponId: "cmx7ledbz001atkk3pyaofm0i",
  couponCode: "MEKAR10",
  paidSaleId: "cmx7ler6400aotkk3u0w3w260",
  pendingPurchaseId: "cmx7lerd400astkk3a7tgp74z",
  preorderId: "cmx7leryh00b0tkk3pge4j2j3",
};

const POSTMAN_VAR_MAP = {
  supplier_id: DEMO_CHAIN.supplierId,
  florist_id: DEMO_CHAIN.floristId,
  customer_id: DEMO_CHAIN.customerId,
  user_id: DEMO_CHAIN.customerId,
  stock_id: DEMO_CHAIN.stockId,
  announcement_id: DEMO_CHAIN.announcementId,
  inventory_id: DEMO_CHAIN.inventoryId,
  product_id: DEMO_CHAIN.productId,
  category_id: DEMO_CHAIN.categoryId,
  component_id: DEMO_CHAIN.componentId,
  address_id: DEMO_CHAIN.addressId,
  order_id: DEMO_CHAIN.pendingOrderId,
  shipment_id: DEMO_CHAIN.shipmentId,
  coupon_id: DEMO_CHAIN.couponId,
  coupon_code: DEMO_CHAIN.couponCode,
  purchase_id: DEMO_CHAIN.pendingPurchaseId,
  preorder_id: DEMO_CHAIN.preorderId,
  transaction_id: DEMO_CHAIN.paidSaleId,
  login_email: "dewi@test.com",
  harvest_id: DEMO_CHAIN.announcementId,
  raw_material_id: DEMO_CHAIN.inventoryId,
  uploaded_image_url:
    "https://pub-cad9cf27a16343a082a40d457060315a.r2.dev/products/catalog-v3/buket-mawar-merah-premium.jpg",
};

function resolvePostmanVars(val) {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map(resolvePostmanVars);
  if (typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = resolvePostmanVars(v);
    }
    return out;
  }
  if (typeof val === "string") {
    return val.replace(/\{\{([^}]+)\}\}/g, (match, name) => {
      const key = name.trim();
      return POSTMAN_VAR_MAP[key] || match;
    });
  }
  return val;
}

const EXPLICIT_BODY_EXAMPLES = {
  "POST /api/customer/payment": {
    orderId: DEMO_CHAIN.pendingOrderId,
  },
  "POST /api/customer/shipping/calculate": {
    addressId: DEMO_CHAIN.addressId,
    items: [{ productId: DEMO_CHAIN.orderItemProductId, quantity: 1 }],
  },
  "POST /api/florist/purchase/rates": {
    stockId: DEMO_CHAIN.stockId,
    quantity: 20,
  },
  "POST /api/florist/purchase": {
    stockId: DEMO_CHAIN.stockId,
    quantity: 20,
    courier: "sicepat",
    service: "reg",
    notes: "Kirim pagi dalam kondisi segar",
  },
  "POST /api/florist/preorders/{id}/rates": {},
  "POST /api/florist/preorders/{id}/pay-final": {
    courier: "jne",
    service: "jtr",
  },
  "POST /api/florist/shipments/rates": {
    orderId: DEMO_CHAIN.pendingOrderId,
  },
  "POST /api/supplier/shipments/rates": {
    orderType: "DIRECT_SALE",
    orderId: DEMO_CHAIN.paidSaleId,
  },
  "POST /api/customer/coupons/validate": {
    code: DEMO_CHAIN.couponCode,
    subtotal: 395000,
    shippingCost: 15000,
    productIds: [DEMO_CHAIN.orderItemProductId],
  },
};

function synthesizeExampleFromJsonSchema(schema, depth = 0) {
  if (!schema || typeof schema !== "object" || depth > 4) return {};
  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    const nonNull = schema.anyOf.find((s) => s.type !== "null") || schema.anyOf[0];
    return synthesizeExampleFromJsonSchema(nonNull, depth + 1);
  }
  if (schema.type === "object" && schema.properties) {
    const obj = {};
    for (const [k, prop] of Object.entries(schema.properties)) {
      if (k === "email") obj[k] = "pelanggan@florahub.biz.id";
      else if (/password/i.test(k)) obj[k] = "SecurePass123!";
      else if (/phone/i.test(k)) obj[k] = "081234567890";
      else if (/postal/i.test(k)) obj[k] = "60241";
      else if (/city/i.test(k)) obj[k] = "Surabaya";
      else if (/province/i.test(k)) obj[k] = "Jawa Timur";
      else if (/address/i.test(k)) obj[k] = "Jl. Raya Darmo No. 45, Wonokromo, Surabaya";
      else if (/image|logo|banner|url/i.test(k)) obj[k] = "https://pub-cad9cf27a16343a082a40d457060315a.r2.dev/uploads/bunga.jpg";
      else if (/date|from|until/i.test(k)) obj[k] = "2026-12-25T00:00:00.000Z";
      else if (/token/i.test(k)) obj[k] = "a".repeat(64);
      else if (k === "stockId") obj[k] = DEMO_CHAIN.stockId;
      else if (k === "announcementId") obj[k] = DEMO_CHAIN.announcementId;
      else if (k === "inventoryId") obj[k] = DEMO_CHAIN.inventoryId;
      else if (k === "productId") obj[k] = DEMO_CHAIN.productId;
      else if (k === "categoryId") obj[k] = DEMO_CHAIN.categoryId;
      else if (k === "addressId") obj[k] = DEMO_CHAIN.addressId;
      else if (k === "orderId") obj[k] = DEMO_CHAIN.pendingOrderId;
      else if (k === "couponId") obj[k] = DEMO_CHAIN.couponId;
      else if (k === "supplierId") obj[k] = DEMO_CHAIN.supplierId;
      else if (k === "floristId") obj[k] = DEMO_CHAIN.floristId;
      else if (k === "userId") obj[k] = DEMO_CHAIN.customerId;
      else if (k === "code") obj[k] = DEMO_CHAIN.couponCode;
      else if (/Id$/.test(k) || k === "id") obj[k] = DEMO_CHAIN.pendingOrderId;
      else obj[k] = synthesizeExampleFromJsonSchema(prop, depth + 1);
    }
    return obj;
  }
  if (schema.type === "array") {
    return [synthesizeExampleFromJsonSchema(schema.items || { type: "string" }, depth + 1)];
  }
  if (schema.type === "integer" || schema.type === "number") {
    return typeof schema.minimum === "number" ? Math.max(1, schema.minimum) : 10;
  }
  if (schema.type === "boolean") return true;
  return "contoh";
}

function normalizePostmanUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  let u = rawUrl.trim().replace(/^\{\{[^}]+\}\}/, "").replace(/^https?:\/\/[^/]+/, "");
  u = u.split(/[?#]/)[0];
  if (!u.startsWith("/")) u = "/" + u;
  return u;
}

function postmanPathMatches(pmPath, openApiPath) {
  const pmSegs = pmPath.split("/").filter(Boolean);
  const oaSegs = openApiPath.split("/").filter(Boolean);
  if (pmSegs.length !== oaSegs.length) return false;
  for (let i = 0; i < oaSegs.length; i++) {
    if (oaSegs[i].startsWith("{")) continue;
    if (pmSegs[i].startsWith("{{") && pmSegs[i].endsWith("}}")) return false;
    if (pmSegs[i] !== oaSegs[i]) return false;
  }
  return true;
}

function loadPostmanRequests() {
  const files = walkFiles(POSTMAN_DIR, (f) => f.endsWith(".request.yaml"));
  const items = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(file, "utf8");
      const doc = yaml.load(raw);
      if (!doc || doc.$kind !== "http-request") continue;
      const pmPath = normalizePostmanUrl(doc.url);
      if (!pmPath) continue;
      const name = path.basename(file, ".request.yaml");
      const relFolder = path.relative(POSTMAN_DIR, path.dirname(file)).replace(/\\/g, " / ");
      const headers = Array.isArray(doc.headers)
        ? doc.headers
            .filter((h) => h && !h.disabled && h.key)
            .map((h) => ({
              key: h.key,
              value: /authorization|cookie|token|secret|api-key/i.test(h.key)
                ? "<REDACTED>"
                : String(h.value ?? ""),
            }))
        : [];
      const queryParams = Array.isArray(doc.queryParams)
        ? doc.queryParams
            .filter((q) => q && q.key)
            .map((q) => ({ key: q.key, value: String(q.value ?? ""), required: !q.disabled }))
        : [];
      let bodyExample = null;
      const bodyType = doc.body?.type || null;
      if (doc.body?.content) {
        if (bodyType === "json") {
          try {
            bodyExample = redactJsonValue(JSON.parse(doc.body.content));
          } catch {
            bodyExample = null;
          }
        } else if (bodyType === "urlencoded" && Array.isArray(doc.body.content)) {
          bodyExample = {};
          for (const f of doc.body.content) {
            if (f?.key) bodyExample[f.key] = /password/i.test(f.key) ? "SecurePass123!" : /secret|token/i.test(f.key) ? "<REDACTED>" : String(f.value ?? "");
          }
        }
      }
      let expectedSuccess = doc.method === "POST" ? 201 : 200;
      const scriptText = Array.isArray(doc.scripts) ? doc.scripts.map((s) => s.code || "").join("\n") : "";
      const codeMatch = scriptText.match(/pm\.expect\(\[([0-9,\s]+)\]\)/);
      if (codeMatch) {
        const codes = codeMatch[1].split(",").map((n) => Number(n.trim())).filter((n) => n >= 200 && n < 300);
        if (codes.length > 0) expectedSuccess = codes[0];
      }
      items.push({
        method: String(doc.method || "GET").toUpperCase(),
        pmPath,
        name,
        folder: relFolder,
        headers,
        queryParams,
        bodyType,
        bodyExample,
        expectedSuccess,
      });
    } catch {
      // skip invalid yaml
    }
  }
  return items;
}

function extractAuthFromSlice(slice, nextPath) {
  if (nextPath === "/api/cron/preorders") {
    return { label: "Cron Secret (Bearer CRON_SECRET)", type: "cron", roles: [] };
  }
  if (nextPath === "/api/webhook/midtrans") {
    return { label: "Midtrans SHA-512 Signature (body.signature_key)", type: "webhook", roles: [] };
  }
  if (nextPath === "/api/webhook/biteship") {
    return { label: "Biteship Webhook Signature Header", type: "webhook", roles: [] };
  }
  if (nextPath.includes("[...notFound]")) {
    return { label: "Publik (404 fallback)", type: "public", roles: [] };
  }
  if (nextPath.includes("[...nextauth]")) {
    return { label: "NextAuth (CSRF & Credentials / Session Cookie)", type: "nextauth", roles: [] };
  }
  const reqAuthMatches = [...slice.matchAll(/requireAuth\s*\([^,)]*(?:,\s*\[([^\]]*)\])?/g)];
  if (reqAuthMatches.length > 0) {
    const roles = new Set();
    for (const m of reqAuthMatches) {
      if (m[1]) {
        for (const rm of m[1].matchAll(/["'`](ADMIN|SUPPLIER|FLORIST|CUSTOMER)["'`]|Role\.(ADMIN|SUPPLIER|FLORIST|CUSTOMER)/g)) {
          roles.add(rm[1] || rm[2]);
        }
      }
    }
    if (roles.size > 0) {
      const list = [...roles].sort();
      return { label: `Bearer JWT / Session (${list.join(", ")})`, type: "bearer", roles: list };
    }
    return { label: "Bearer JWT / Session (Authenticated)", type: "bearer", roles: [] };
  }
  if (/createPreOrderSnapPayment|confirmPreOrderMidtransPayment/.test(slice)) {
    return { label: "Bearer JWT / Session (FLORIST)", type: "bearer", roles: ["FLORIST"] };
  }
  if (/getServerSession|decodeRfc7519Jwt/.test(slice)) {
    return { label: "Bearer JWT / Session (Opsional)", type: "optional", roles: [] };
  }
  return { label: "Publik", type: "public", roles: [] };
}

function extractLeadingComment(content, index) {
  const before = content.slice(0, index).split(/\r?\n/);
  const comments = [];
  for (let i = before.length - 2; i >= 0 && i >= before.length - 6; i--) {
    const line = before[i].trim();
    if (!line) {
      if (comments.length > 0) break;
      continue;
    }
    if (line.startsWith("//")) comments.unshift(line.replace(/^\/\/\s*/, ""));
    else break;
  }
  return comments.join(" ").trim();
}

function extractQueryParamsFromSlice(slice) {
  const names = new Set();
  for (const m of slice.matchAll(/searchParams\.get\(\s*["'`]([a-zA-Z0-9_]+)["'`]\s*\)/g)) {
    names.add(m[1]);
  }
  if (/parsePaginationParams/.test(slice)) {
    names.add("page");
    names.add("limit");
  }
  return [...names];
}

function extractZodSchemaNameFromSlice(slice) {
  const m = slice.match(/\b(\w+Schema)\.(?:safeParse|parse)\(/);
  return m ? m[1] : null;
}

function extractSuccessMessageFromSlice(slice) {
  // Find NextResponse.json({ success: true, ... message: "..." })
  const blocks = [...slice.matchAll(/NextResponse\.json\(\s*\{([\s\S]{0,600}?)\}\s*(?:,\s*\{\s*status:\s*(\d+)\s*\})?/g)];
  for (const b of blocks) {
    const body = b[1];
    const st = b[2] ? Number(b[2]) : 200;
    if (st >= 200 && st < 300 && /success:\s*true/.test(body)) {
      const msg = body.match(/message:\s*["'`]([^"'`\n]{3,140})["'`]/);
      if (msg) return { message: msg[1], status: st, body };
      return { message: null, status: st, body };
    }
  }
  return null;
}

function extractErrorMessagesFromSlice(slice) {
  const errs = {};
  const blocks = [...slice.matchAll(/NextResponse\.json\(\s*\{([\s\S]{0,400}?)\}\s*,\s*\{\s*status:\s*(4\d\d|5\d\d)\b/g)];
  for (const b of blocks) {
    const body = b[1];
    if (/NextResponse\.json\s*\(/.test(body) || !/success:\s*false/.test(body)) continue;
    const st = Number(b[2]);
    const msg = body.match(/message:\s*["'`]([^"'`\n]{3,140})["'`]/);
    if (!errs[st] && msg) errs[st] = msg[1];
  }
  return errs;
}

function buildRealisticSuccessExample(ep, sliceInfo) {
  if (ep.kind === "CATCH_ALL_NOT_FOUND") return null;
  if (ep.isHtmlLabel) return "<!DOCTYPE html><html lang=\"id\"><head><title>Label Pengiriman ORD-20261218-0001 — FloraHub</title></head><body>...</body></html>";

  if (ep.openApiPath === "/api/cron/preorders") {
    return { success: true, expired: 0, reminded: 2 };
  }
  if (ep.openApiPath === "/api/webhook/midtrans") {
    return { success: true, message: "Notification processed" };
  }
  if (ep.openApiPath === "/api/webhook/biteship") {
    return { success: true, message: "Webhook processed" };
  }
  if (ep.openApiPath === "/api/auth/{nextauth}") {
    return ep.method === "GET"
      ? { user: { id: "cm0user000000000000000001", name: "Siti Rahmawati", email: "siti.rahmawati@florahub.biz.id", role: "CUSTOMER" }, expires: "2027-01-17T06:00:00.000Z" }
      : { url: "http://localhost:3000/" };
  }

  const domain = inferDomainEntity(ep.openApiPath);
  const isCollection = ep.method === "GET" && !ep.openApiPath.includes("{");
  const hasPagination = sliceInfo?.body && /pagination|buildPaginationMeta/.test(sliceInfo.body);
  const msg = sliceInfo?.message || (
    ep.method === "POST" ? "Data berhasil dibuat" :
    ep.method === "DELETE" ? "Data berhasil dihapus" :
    ep.method === "PUT" || ep.method === "PATCH" ? "Data berhasil diperbarui" :
    "Data berhasil diambil"
  );

  if (ep.openApiPath === "/api/customer/coupons/validate") {
    return { success: true, message: "Kupon valid", data: { coupon: DOMAIN_EXAMPLES.coupon, discount: 59250, finalTotal: 335750 } };
  }
  if (ep.openApiPath === "/api/customer/checkout") {
    return { success: true, message: "Checkout berhasil", data: { order: DOMAIN_EXAMPLES.order, payment: DOMAIN_EXAMPLES.payment } };
  }
  if (ep.openApiPath === "/api/florist/purchase/rates" || ep.openApiPath === "/api/florist/preorders/{id}/rates") {
    return {
      success: true,
      message: sliceInfo?.message || "Tarif pengiriman B2B berhasil diambil",
      data: {
        origin: { city: "Batu", postalCode: "65317" },
        destination: { city: "Surabaya", postalCode: "60271" },
        weightInGrams: 2000,
        rates: [
          {
            rate_id: "sicepat-reg",
            rate_name: "SiCepat Reguler (1 - 2 days) - Rp 30.000",
            courier: { code: "sicepat", name: "SiCepat", service_name: "Reguler", service_code: "reg" },
            price: 30000,
            estimated_days: "1 - 2 days",
          },
        ],
        cheapest: {
          rate_id: "sicepat-reg",
          rate_name: "SiCepat Reguler (1 - 2 days) - Rp 30.000",
          courier: { code: "sicepat", name: "SiCepat", service_name: "Reguler", service_code: "reg" },
          price: 30000,
          estimated_days: "1 - 2 days",
        },
      },
    };
  }
  if (ep.openApiPath.includes("shipping-rates") || ep.openApiPath.endsWith("/rates")) {
    return {
      success: true,
      message: "Tarif pengiriman berhasil diambil",
      data: {
        rates: [DOMAIN_EXAMPLES.shippingRate],
        lockedCourier: { courier: "jne", service: "reg", shippingCost: 15000 },
      },
    };
  }
  if (ep.openApiPath.endsWith("/track")) {
    return { success: true, message: "Status pelacakan berhasil diambil", data: { shipment: DOMAIN_EXAMPLES.shipment, history: [{ status: "picked", note: "Paket telah dijemput kurir", updatedAt: "2026-12-18T06:30:00.000Z" }] } };
  }
  if (ep.openApiPath.endsWith("/purchase-check")) {
    return { success: true, data: { hasPurchased: true, canReview: true, orderId: DOMAIN_EXAMPLES.order.id } };
  }
  if (ep.openApiPath === "/api/upload") {
    return { success: true, message: "Gambar berhasil diunggah", data: DOMAIN_EXAMPLES.upload || inferDomainEntity("/api/upload").item };
  }
  if (ep.method === "DELETE") {
    return { success: true, message: msg };
  }

  if (isCollection) {
    const dataObj = { [domain.plural]: [domain.item] };
    if (hasPagination) dataObj.pagination = DOMAIN_EXAMPLES.pagination;
    return { success: true, message: msg, data: dataObj };
  }

  return {
    success: true,
    message: msg,
    data: { [domain.singular]: domain.item },
  };
}

function buildDescription(method, nextPath, kind, comment, pm) {
  if (kind === "CATCH_ALL_NOT_FOUND") {
    return `Handler fallback untuk request ${method} ke path /api/* yang tidak terdaftar. Selalu mengembalikan respons 404 JSON terstruktur.`;
  }
  if (kind === "NEXTAUTH_HANDLER") {
    return `Handler autentikasi NextAuth.js. Mencakup sub-endpoint \`GET /api/auth/csrf\`, \`POST /api/auth/callback/credentials\`, \`GET /api/auth/session\`, dan \`POST /api/auth/signout\`.`;
  }
  if (comment && comment.length >= 12 && !comment.startsWith("TODO")) {
    return comment.replace(/\|/g, "/");
  }
  if (pm?.name) {
    return `${pm.name} (${pm.folder})`.replace(/\|/g, "/");
  }
  const segs = nextPath.replace(/^\/api\//, "").split("/").filter((s) => !s.startsWith("["));
  const actionMap = { GET: "Mengambil data", POST: "Membuat atau memproses", PUT: "Memperbarui penuh", PATCH: "Memperbarui sebagian", DELETE: "Menghapus" };
  return `${actionMap[method] || method} ${segs.join(" ")}`;
}

// Verified live sample responses (clean JSON, without truncation artifacts)
const VERIFIED_LIVE_SAMPLES = {
  "GET /api/products": {
    status: 200,
    success: {
      success: true,
      message: "Daftar produk berhasil diambil",
      data: {
        products: [DOMAIN_EXAMPLES.product],
        pagination: { page: 1, limit: 1, total: 50, totalPages: 50, hasNext: true, hasPrev: false },
      },
    },
    errorStatus: 404,
    error: { success: false, message: "Produk tidak ditemukan" },
  },
  "GET /api/categories": {
    status: 200,
    success: {
      success: true,
      message: "Daftar kategori berhasil diambil",
      data: { categories: [DOMAIN_EXAMPLES.category] },
    },
  },
  "GET /api/categories/{id}": {
    errorStatus: 404,
    error: { success: false, message: "Kategori bunga tidak ditemukan" },
  },
  "POST /api/auth/register": {
    status: 201,
    success: {
      success: true,
      message: "Register berhasil",
      data: {
        id: "cm0user000000000000000001",
        name: "Siti Rahmawati",
        email: "siti.rahmawati@florahub.biz.id",
        role: "CUSTOMER",
        createdAt: "2026-12-18T05:53:17.014Z",
      },
    },
    errorStatus: 400,
    error: {
      success: false,
      message: "Validation error",
      errors: [{ code: "invalid_format", format: "email", path: ["email"], message: "Email tidak valid" }],
    },
  },
  "POST /api/auth/forgot-password": {
    status: 200,
    success: {
      success: true,
      message: "Jika email terdaftar pada akun aktif, tautan pengaturan ulang kata sandi telah dikirim. Periksa kotak masuk atau folder spam Anda.",
    },
    errorStatus: 429,
    error: { success: false, message: "Terlalu banyak permintaan. Silakan coba lagi nanti." },
  },
  "GET /api/customer/addresses": {
    status: 200,
    success: {
      success: true,
      message: "Daftar alamat berhasil diambil",
      data: {
        items: [DOMAIN_EXAMPLES.address],
        pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
      },
    },
  },
  "POST /api/customer/addresses": {
    status: 201,
    success: {
      success: true,
      message: "Alamat berhasil ditambahkan",
      data: { address: DOMAIN_EXAMPLES.address },
    },
    errorStatus: 400,
    error: {
      success: false,
      message: "Label wajib diisi",
      errors: [{ code: "too_small", path: ["label"], message: "Label wajib diisi" }],
    },
  },
  "GET /api/admin/stats": {
    status: 200,
    success: {
      success: true,
      data: {
        users: { total: 18, active: 18, admins: 2, suppliers: 5, florists: 5, customers: 6 },
        catalog: { totalProducts: 50, activeProducts: 50, totalCategories: 10 },
        b2cOrders: { total: 10, settledRevenue: 4573000, pendingCount: 2 },
      },
    },
    errorStatus: 403,
    error: { success: false, message: "Forbidden: Endpoint ini khusus untuk admin" },
  },
  "GET /api/cron/preorders": {
    errorStatus: 401,
    error: { success: false },
  },
  "POST /api/webhook/midtrans": {
    errorStatus: 400,
    error: { success: false, message: "Invalid notification" },
  },
  "POST /api/webhook/biteship": {
    errorStatus: 503,
    error: { success: false, message: "Webhook not configured" },
  },
  "GET /api/{notFound}": {
    errorStatus: 404,
    error: { success: false, message: "Endpoint API tidak ditemukan: /api/endpoint-tidak-ada" },
  },
};

function loadLiveSamples(samplesPath) {
  const map = {};
  if (!samplesPath || !fs.existsSync(samplesPath)) return map;
  const raw = fs.readFileSync(samplesPath, "utf8").replace(/^\uFEFF/, "");
  const arr = JSON.parse(raw);
  for (const item of arr) {
    if (!item?.key || typeof item.body !== "string") continue;
    if (item.body.includes("... [truncated]")) continue; // avoid broken JSON strings
    try {
      const parsed = JSON.parse(item.body);
      // Hindari contoh koleksi kosong ([]) dari akun dummy baru; gunakan contoh domain realistis bila kosong
      const dataObj = parsed?.data;
      if (dataObj && typeof dataObj === "object") {
        const arrayVals = Object.values(dataObj).filter(Array.isArray);
        if (arrayVals.length > 0 && arrayVals.every((a) => a.length === 0)) continue;
      }
      map[item.key] = { status: item.status, body: parsed, role: item.role };
    } catch {
      // skip non-JSON
    }
  }
  return map;
}

function main() {
  const samplesPath = process.argv[2];
  const liveSamples = loadLiveSamples(samplesPath);
  const postmanItems = loadPostmanRequests();
  const routeFiles = walkFiles(API_DIR, (f) => path.basename(f) === "route.ts").sort();

  // Convert all Zod schemas from lib/validations/schemas.ts to OpenAPI JSON schemas
  const zodJsonSchemas = {};
  for (const [name, schema] of Object.entries(zodSchemasModule)) {
    if (schema && typeof schema === "object" && "_zod" in schema) {
      try {
        zodJsonSchemas[name] = stripJsonSchemaMeta(z.toJSONSchema(schema, { unrepresentable: "any" }));
      } catch {
        // skip
      }
    }
  }

  const endpoints = [];
  let matchedPostmanCount = 0;
  let linkedZodCount = 0;

  for (const file of routeFiles) {
    const content = fs.readFileSync(file, "utf8");
    const nextPath = toNextPath(file);
    const openApiPath = toOpenApiPath(file);
    const kind = classifyEndpointKind(nextPath);
    const group = openApiPath.split("/")[2] || "root";
    const tag = resolveTag(group, kind);

    const exportRegex = /export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS)\b/g;
    const matches = [...content.matchAll(exportRegex)];
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const method = m[1];
      const start = m.index;
      const end = i + 1 < matches.length ? matches[i + 1].index : content.length;
      const slice = content.slice(start, end);
      const comment = extractLeadingComment(content, start);
      const auth = extractAuthFromSlice(slice, nextPath);
      const rateLimit = resolveRateLimitTier(method, openApiPath);
      const isHtmlLabel = openApiPath.endsWith("/label") && method === "GET";

      const pm =
        kind === "CATCH_ALL_NOT_FOUND" || kind === "NEXTAUTH_HANDLER"
          ? null
          : postmanItems.find((p) => p.method === method && postmanPathMatches(p.pmPath, openApiPath));
      if (pm) matchedPostmanCount++;

      const zodSchemaName = extractZodSchemaNameFromSlice(slice);
      const zodSchema = zodSchemaName ? zodJsonSchemas[zodSchemaName] : null;
      if (zodSchema) linkedZodCount++;

      const sliceInfo = extractSuccessMessageFromSlice(slice);
      const sliceErrors = extractErrorMessagesFromSlice(slice);
      const queryParamNames = extractQueryParamsFromSlice(slice);

      const key = `${method} ${openApiPath}`;
      const verified = VERIFIED_LIVE_SAMPLES[key];
      const live = liveSamples[key];

      const successCode =
        kind === "CATCH_ALL_NOT_FOUND"
          ? 404
          : verified?.status || sliceInfo?.status || pm?.expectedSuccess || (method === "POST" ? 201 : 200);

      const successExample =
        live && live.status >= 200 && live.status < 300
          ? live.body
          : verified?.success !== undefined
            ? verified.success
            : buildRealisticSuccessExample({ method, openApiPath, kind, isHtmlLabel }, sliceInfo);

      const testedSuccess = Boolean((live && live.status >= 200 && live.status < 300) || verified?.success);
      const testedError = Boolean(verified?.error || (live && live.status >= 400));

      let errorCode = verified?.errorStatus;
      let errorExample = verified?.error;
      if (!errorExample) {
        const firstSliceErrCode = Object.keys(sliceErrors).map(Number).sort((a, b) => a - b)[0];
        if (firstSliceErrCode) {
          errorCode = firstSliceErrCode;
          errorExample = { success: false, message: sliceErrors[firstSliceErrCode] };
        } else if (auth.type === "bearer" || auth.type === "cron") {
          errorCode = 401;
          errorExample = { success: false, message: "Tidak terautentikasi: Silakan login terlebih dahulu" };
        } else {
          errorCode = 400;
          errorExample = { success: false, message: "Permintaan tidak valid" };
        }
      }

      const description = buildDescription(method, nextPath, kind, comment, pm);

      endpoints.push({
        method,
        openApiPath,
        nextPath,
        group,
        tag,
        kind,
        auth,
        rateLimit,
        description,
        isHtmlLabel,
        zodSchemaName,
        zodSchema,
        queryParamNames,
        sliceErrors,
        successCode,
        successExample,
        errorCode,
        errorExample,
        testedSuccess,
        testedError,
        pm,
      });
    }
  }

  // Sort endpoints by tag order, then path, then method
  const tagRank = new Map(ORDERED_TAGS.map((t, idx) => [t.name, idx]));
  const methodRank = { GET: 1, POST: 2, PUT: 3, PATCH: 4, DELETE: 5, OPTIONS: 6 };
  endpoints.sort((a, b) => {
    const tr = (tagRank.get(a.tag) ?? 99) - (tagRank.get(b.tag) ?? 99);
    if (tr !== 0) return tr;
    const pr = a.openApiPath.localeCompare(b.openApiPath);
    if (pr !== 0) return pr;
    return (methodRank[a.method] ?? 9) - (methodRank[b.method] ?? 9);
  });

  const openApi = {
    openapi: "3.0.3",
    info: {
      title: "FloraHub API Reference",
      version: "1.0.0",
      description: [
        "Dokumentasi resmi RESTful API **FloraHub** — platform e-commerce dan manajemen rantai pasok florikultura (Customer, Florist, Supplier, Admin).",
        "",
        "### Autentikasi",
        "- **Bearer JWT (RFC 7519, HS256)**: Kirim header `Authorization: Bearer <token>` pada setiap endpoint terproteksi. Token diperoleh melalui `POST /api/auth/callback/credentials` (atau cookie `next-auth.session-token` setelah login web).",
        "- **Role-Based Access Control (RBAC)**: Hak akses dibagi ke 4 peran: `CUSTOMER`, `FLORIST`, `SUPPLIER`, dan `ADMIN`. Status `401` menandakan belum terautentikasi; `403` menandakan peran tidak memiliki wewenang.",
        "",
        "### Format Respons & Error",
        "Seluruh endpoint JSON mengembalikan amplop standar `{ \"success\": true|false, \"message\": \"...\", \"data\": ... }`. Validasi gagal (`400`) menyertakan array `errors` terstruktur.",
        "",
        "### Rate Limiting",
        "Setiap respons menyertakan header `X-RateLimit-Limit`, `X-RateLimit-Remaining`, dan `X-RateLimit-Reset` (`AUTH`: 10/menit, `UPLOAD`: 30/menit, `MUTATION`: 60/menit, `READ`: 120/menit; webhook & cron dikecualikan).",
      ].join("\n"),
    },
    servers: [
      { url: "http://localhost:3000", description: "Local Development Server" },
    ],
    tags: ORDERED_TAGS,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Tempel token JWT (tanpa awalan 'Bearer') dari cookie next-auth.session-token.",
        },
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "next-auth.session-token",
          description: "Cookie sesi NextAuth.js aktif di browser.",
        },
        cronSecret: {
          type: "http",
          scheme: "bearer",
          description: "Token CRON_SECRET khusus endpoint penjadwalan.",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["success", "message"],
          properties: {
            success: { type: "boolean", example: false },
            message: { type: "string", example: "Permintaan tidak valid" },
            errors: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  path: { type: "array", items: { type: "string" } },
                  message: { type: "string" },
                },
              },
            },
          },
        },
        ...zodJsonSchemas,
      },
    },
    paths: {},
  };

  for (const ep of endpoints) {
    if (!openApi.paths[ep.openApiPath]) openApi.paths[ep.openApiPath] = {};

    const parameters = [];
    const seenParams = new Set();
    for (const pm of ep.openApiPath.matchAll(/\{([^}]+)\}/g)) {
      parameters.push({
        name: pm[1],
        in: "path",
        required: true,
        schema: { type: "string" },
        description: `Identifier ${pm[1]}`,
      });
      seenParams.add(`path:${pm[1]}`);
    }

    // Merge query params from Postman + route searchParams + Zod query schema
    const pmQueryMap = new Map((ep.pm?.queryParams || []).map((q) => [q.key, q]));
    const zodQueryProps =
      ep.method === "GET" && ep.zodSchema?.type === "object" && ep.zodSchema.properties
        ? ep.zodSchema.properties
        : {};

    const allQueryNames = new Set([
      ...pmQueryMap.keys(),
      ...ep.queryParamNames,
      ...Object.keys(zodQueryProps),
    ]);
    for (const qName of allQueryNames) {
      if (seenParams.has(`query:${qName}`)) continue;
      seenParams.add(`query:${qName}`);
      const pmQ = pmQueryMap.get(qName);
      const zProp = zodQueryProps[qName];
      const paramSchema = zProp ? { ...zProp } : { type: "string" };
      if (pmQ?.value && !pmQ.value.startsWith("{{")) paramSchema.example = pmQ.value;
      else if (qName === "page") paramSchema.example = "1";
      else if (qName === "limit") paramSchema.example = "20";
      parameters.push({
        name: qName,
        in: "query",
        required: false,
        schema: paramSchema,
      });
    }

    const security =
      ep.auth.type === "bearer"
        ? [{ bearerAuth: [] }, { cookieAuth: [] }]
        : ep.auth.type === "cron"
          ? [{ cronSecret: [] }]
          : [];

    const responses = {};
    if (ep.kind !== "CATCH_ALL_NOT_FOUND") {
      responses[String(ep.successCode)] = ep.isHtmlLabel
        ? {
            description: "HTML label pengiriman siap cetak",
            content: { "text/html": { schema: { type: "string" }, example: ep.successExample } },
          }
        : {
            description: "Permintaan berhasil",
            content: { "application/json": { schema: { type: "object" }, example: ep.successExample } },
          };
    }

    // Add real error responses parsed from the route + standard auth/server errors
    responses[String(ep.errorCode)] = {
      description: ep.errorCode === 400 ? "Input tidak valid" : ep.errorCode === 401 ? "Tidak terautentikasi" : ep.errorCode === 403 ? "Akses ditolak" : ep.errorCode === 404 ? "Data tidak ditemukan" : ep.errorCode === 429 ? "Melebihi batas rate limit" : "Kesalahan respons",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ErrorResponse" },
          example: ep.errorExample,
        },
      },
    };
    for (const [stStr, msg] of Object.entries(ep.sliceErrors)) {
      if (!responses[stStr]) {
        responses[stStr] = {
          description: Number(stStr) === 400 ? "Input tidak valid" : Number(stStr) === 404 ? "Data tidak ditemukan" : Number(stStr) === 409 ? "Konflik data" : "Error",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ErrorResponse" },
              example: { success: false, message: msg },
            },
          },
        };
      }
    }
    if (!responses["401"] && ep.auth.type === "bearer") {
      responses["401"] = {
        description: "Tidak terautentikasi",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
            example: { success: false, message: "Tidak terautentikasi: Silakan login terlebih dahulu" },
          },
        },
      };
    }
    if (!responses["403"] && ep.auth.roles.length > 0) {
      responses["403"] = {
        description: "Peran tidak memiliki wewenang",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
            example: { success: false, message: `Forbidden: Endpoint ini khusus untuk ${ep.auth.roles.join(" atau ").toLowerCase()}` },
          },
        },
      };
    }
    if (!responses["500"]) {
      responses["500"] = {
        description: "Kesalahan internal server",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
            example: { success: false, message: "Terjadi kesalahan internal server" },
          },
        },
      };
    }

    const baseSummary = ep.pm?.name || `${ep.method} ${ep.openApiPath}`;
    let summary = baseSummary;
    let integrationNote = "";

    const isMidtransConfirm = /confirm-(deposit-|final-)?midtrans/.test(ep.openApiPath);
    if (isMidtransConfirm) {
      summary = `[Callback] ${baseSummary}`;
      integrationNote =
        "> **Catatan Integrasi:** Endpoint callback otomatis setelah pembayaran di popup Midtrans Snap (`onSuccess`). Memerlukan `transactionId` (UUID asli dari Midtrans).\n\n";
    } else if (ep.kind === "WEBHOOK") {
      summary = `[Webhook] ${baseSummary}`;
      integrationNote =
        "> **Catatan Integrasi:** Endpoint server-to-server yang dipanggil oleh layanan eksternal dengan verifikasi signature kriptografi.\n\n";
    } else if (ep.kind === "CRON") {
      summary = `[Cron] ${baseSummary}`;
      integrationNote =
        "> **Catatan Integrasi:** Endpoint terjadwal (Vercel Cron) yang dilindungi oleh header `Authorization: Bearer <CRON_SECRET>`.\n\n";
    } else if (ep.kind === "CATCH_ALL_NOT_FOUND") {
      summary = `[System] ${baseSummary}`;
      integrationNote =
        "> **Catatan Sistem:** Fallback global untuk path `/api/*` yang tidak terdaftar (selalu mengembalikan `404`).\n\n";
    } else if (ep.openApiPath === "/api/auth/reset-password") {
      summary = `[Email Link] ${baseSummary}`;
      integrationNote =
        "> **Catatan Integrasi:** Memerlukan token 64-karakter hex dari tautan email reset kata sandi.\n\n";
    } else if (ep.openApiPath === "/api/upload") {
      summary = `[Multipart] ${baseSummary}`;
      integrationNote =
        "> **Catatan Integrasi:** Memerlukan file gambar biner (`JPG`/`PNG`/`WebP`/`GIF`, maks 5MB) dengan validasi magic bytes.\n\n";
    } else if (
      ep.openApiPath.endsWith("/shipments/auto-create") ||
      ep.openApiPath.endsWith("/handover")
    ) {
      summary = `[External] ${baseSummary}`;
      integrationNote =
        "> **Catatan Integrasi:** Memanggil API eksternal Biteship secara langsung dan memperbarui status pengiriman di database.\n\n";
    }

    const op = {
      tags: [ep.tag],
      summary,
      description: `${integrationNote}${ep.description}\n\n**Autentikasi:** ${ep.auth.label} · **Rate Limit:** ${ep.rateLimit}`,
      security,
      parameters,
      responses,
    };

    if (["POST", "PUT", "PATCH"].includes(ep.method) && ep.kind !== "CATCH_ALL_NOT_FOUND") {
      if (isMidtransConfirm) {
        op.requestBody = {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["transactionId"],
                properties: {
                  transactionId: {
                    type: "string",
                    description: "UUID transaction_id asli dari Midtrans setelah pembayaran Snap berhasil.",
                    example: "00000000-0000-0000-0000-000000000000",
                  },
                },
              },
              example: { transactionId: "00000000-0000-0000-0000-000000000000" },
            },
          },
        };
      } else if (ep.openApiPath === "/api/upload") {
        op.requestBody = {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["file"],
                properties: {
                  file: { type: "string", format: "binary", description: "File gambar JPG, PNG, WebP, atau GIF (maks 5MB)" },
                  folder: { type: "string", example: "products", description: "Folder tujuan penyimpanan R2" },
                },
              },
            },
          },
        };
      } else {
        const bodySchema =
          ep.zodSchemaName && ep.zodSchema
            ? { $ref: `#/components/schemas/${ep.zodSchemaName}` }
            : { type: "object" };
        const epKey = `${ep.method} ${ep.openApiPath}`;
        const rawExample =
          EXPLICIT_BODY_EXAMPLES[epKey] ||
          ep.pm?.bodyExample ||
          (ep.zodSchema ? synthesizeExampleFromJsonSchema(ep.zodSchema) : undefined);
        const bodyExample = rawExample ? resolvePostmanVars(rawExample) : undefined;
        op.requestBody = {
          required: true,
          content: {
            "application/json": {
              schema: bodySchema,
              ...(bodyExample ? { example: bodyExample } : {}),
            },
          },
        };
      }
    }

    openApi.paths[ep.openApiPath][ep.method.toLowerCase()] = op;
  }

  // Explicit NextAuth sub-routes so API clients (Scalar / Swagger) don't URL-encode "/" in {nextauth}
  delete openApi.paths["/api/auth/{nextauth}"];
  openApi.paths["/api/auth/csrf"] = {
    get: {
      tags: ["Authentication"],
      summary: "Get CSRF Token",
      description: "Mengambil token CSRF NextAuth.js yang wajib disertakan pada request login (`POST /api/auth/callback/credentials`) dan logout (`POST /api/auth/signout`).\n\n**Autentikasi:** Publik · **Rate Limit:** READ (120 req/menit)",
      security: [],
      parameters: [],
      responses: {
        "200": {
          description: "Token CSRF berhasil diambil",
          content: {
            "application/json": {
              schema: { type: "object", properties: { csrfToken: { type: "string" } } },
              example: { csrfToken: "<CSRF_TOKEN>" },
            },
          },
        },
        "500": {
          description: "Kesalahan internal server",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" }, example: { success: false, message: "Terjadi kesalahan internal server" } } },
        },
      },
    },
  };
  openApi.paths["/api/auth/session"] = {
    get: {
      tags: ["Authentication"],
      summary: "Get Active Session",
      description: "Mengambil informasi sesi pengguna yang sedang login beserta token JWT aktif.\n\n**Autentikasi:** Cookie Session / Bearer JWT · **Rate Limit:** READ (120 req/menit)",
      security: [{ cookieAuth: [] }, { bearerAuth: [] }],
      parameters: [],
      responses: {
        "200": {
          description: "Data sesi aktif (kosong jika belum login)",
          content: {
            "application/json": {
              schema: { type: "object" },
              example: {
                user: { id: "cm0user000000000000000001", name: "Siti Rahmawati", email: "siti.rahmawati@florahub.biz.id", role: "CUSTOMER" },
                expires: "2027-01-18T06:42:42.767Z",
                token: "<JWT_TOKEN>",
              },
            },
          },
        },
        "500": {
          description: "Kesalahan internal server",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" }, example: { success: false, message: "Terjadi kesalahan internal server" } } },
        },
      },
    },
  };
  openApi.paths["/api/auth/providers"] = {
    get: {
      tags: ["Authentication"],
      summary: "List Auth Providers",
      description: "Menampilkan daftar provider autentikasi NextAuth.js yang aktif.\n\n**Autentikasi:** Publik · **Rate Limit:** READ (120 req/menit)",
      security: [],
      parameters: [],
      responses: {
        "200": {
          description: "Daftar provider berhasil diambil",
          content: {
            "application/json": {
              schema: { type: "object" },
              example: {
                credentials: {
                  id: "credentials",
                  name: "Credentials",
                  type: "credentials",
                  signinUrl: "http://localhost:3000/api/auth/signin/credentials",
                  callbackUrl: "http://localhost:3000/api/auth/callback/credentials",
                },
              },
            },
          },
        },
        "500": {
          description: "Kesalahan internal server",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" }, example: { success: false, message: "Terjadi kesalahan internal server" } } },
        },
      },
    },
  };
  openApi.paths["/api/auth/callback/credentials"] = {
    post: {
      tags: ["Authentication"],
      summary: "[CSRF Form] Sign In (Credentials)",
      description: "Login menggunakan email dan password. Wajib menyertakan `csrfToken` dari `GET /api/auth/csrf` dalam format `application/x-www-form-urlencoded`.\n\n**Autentikasi:** Publik (CSRF Protected) · **Rate Limit:** AUTH (10 req/menit)",
      security: [],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          "application/x-www-form-urlencoded": {
            schema: {
              type: "object",
              required: ["csrfToken", "email", "password"],
              properties: {
                csrfToken: { type: "string", description: "Nilai csrfToken dari GET /api/auth/csrf" },
                email: { type: "string", format: "email", example: "pelanggan@florahub.biz.id" },
                password: { type: "string", format: "password", example: "password123" },
                json: { type: "string", default: "true", example: "true" },
              },
            },
            example: {
              csrfToken: "<CSRF_TOKEN>",
              email: "pelanggan@florahub.biz.id",
              password: "password123",
              json: "true",
            },
          },
        },
      },
      responses: {
        "200": {
          description: "Login berhasil dan cookie sesi JWT diterbitkan",
          content: { "application/json": { schema: { type: "object" }, example: { url: "http://localhost:3000/" } } },
        },
        "401": {
          description: "Kredensial tidak valid atau akun tidak aktif",
          content: { "application/json": { schema: { type: "object" }, example: { url: "http://localhost:3000/api/auth/error?error=Email%20atau%20password%20salah%20atau%20akun%20tidak%20aktif" } } },
        },
        "429": {
          description: "Melebihi batas percobaan login",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" }, example: { success: false, message: "Terlalu banyak permintaan. Silakan coba lagi nanti." } } },
        },
        "500": {
          description: "Kesalahan internal server",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" }, example: { success: false, message: "Terjadi kesalahan internal server" } } },
        },
      },
    },
  };
  openApi.paths["/api/auth/signout"] = {
    post: {
      tags: ["Authentication"],
      summary: "[CSRF Form] Sign Out",
      description: "Menghapus cookie sesi pengguna aktif. Wajib menyertakan `csrfToken` dari `GET /api/auth/csrf`.\n\n**Autentikasi:** Cookie Session (CSRF Protected) · **Rate Limit:** AUTH (10 req/menit)",
      security: [{ cookieAuth: [] }],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          "application/x-www-form-urlencoded": {
            schema: {
              type: "object",
              required: ["csrfToken"],
              properties: {
                csrfToken: { type: "string", description: "Nilai csrfToken dari GET /api/auth/csrf" },
                json: { type: "string", default: "true", example: "true" },
              },
            },
            example: { csrfToken: "<CSRF_TOKEN>", json: "true" },
          },
        },
      },
      responses: {
        "200": {
          description: "Logout berhasil",
          content: { "application/json": { schema: { type: "object" }, example: { url: "http://localhost:3000/" } } },
        },
        "500": {
          description: "Kesalahan internal server",
          content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" }, example: { success: false, message: "Terjadi kesalahan internal server" } } },
        },
      },
    },
  };

  const openApiJsonPath = path.join(OUT_DIR, "openapi.json");
  const openApiYamlPath = path.join(OUT_DIR, "openapi.yaml");
  const jsonStr = JSON.stringify(openApi, null, 2);
  const yamlStr = yaml.dump(openApi, { lineWidth: 120, noRefs: true });
  fs.writeFileSync(openApiJsonPath, jsonStr, "utf8");
  fs.writeFileSync(openApiYamlPath, yamlStr, "utf8");

  // Build Markdown documentation
  const businessCount = endpoints.filter((e) => e.kind === "BUSINESS").length;
  const systemCount = endpoints.length - businessCount;
  const md = [];
  md.push("# Dokumentasi Semua Endpoint API — FloraHub");
  md.push("");
  md.push(`- **Total file route**: \`${routeFiles.length}\` | **Total handler HTTP**: \`${endpoints.length}\` (${businessCount} bisnis + ${systemCount} sistem/khusus)`);
  md.push(`- **Spesifikasi OpenAPI 3.0.3**: \`docs/api/openapi.json\` & \`docs/api/openapi.yaml\` (terhubung ke ${Object.keys(zodJsonSchemas).length} skema Zod aktual proyek)`);
  md.push(`- **Portal API Docs Interaktif**: \`/api-docs\` (Scalar API Reference memuat \`/api-docs/openapi.json\`)`);
  md.push("");

  for (const t of ORDERED_TAGS) {
    const list = endpoints.filter((e) => e.tag === t.name);
    if (list.length === 0) continue;
    md.push(`## ${t.name} (${list.length} handler)`);
    md.push("");
    md.push(t.description);
    md.push("");
    md.push("| Method | Path | Autentikasi / Role | Rate Limit | Skema Validasi | Deskripsi |");
    md.push("|---|---|---|---|---|---|");
    for (const ep of list) {
      md.push(`| \`${ep.method}\` | \`${ep.openApiPath}\` | ${ep.auth.label} | ${ep.rateLimit} | ${ep.zodSchemaName ? `\`${ep.zodSchemaName}\`` : "—"} | ${ep.description} |`);
    }
    md.push("");
  }

  const mdPath = path.join(OUT_DIR, "DOKUMENTASI_ENDPOINT.md");
  const mdStr = md.join("\n");
  fs.writeFileSync(mdPath, mdStr, "utf8");

  // Validation
  const reparsedJson = JSON.parse(fs.readFileSync(openApiJsonPath, "utf8"));
  const reparsedYaml = yaml.load(fs.readFileSync(openApiYamlPath, "utf8"));
  let oaHandlerCount = 0;
  let missingResp = 0;
  for (const [p, ops] of Object.entries(reparsedJson.paths)) {
    for (const [m, op] of Object.entries(ops)) {
      oaHandlerCount++;
      const codes = Object.keys(op.responses || {}).map(Number);
      const has2xx = codes.some((c) => c >= 200 && c < 300);
      const hasErr = codes.some((c) => c >= 400);
      if ((!has2xx && !p.includes("{notFound}")) || !hasErr) {
        missingResp++;
        console.error(`MISSING_RESP ${m.toUpperCase()} ${p}`);
      }
    }
  }

  const secretRegex = /eyJ[A-Za-z0-9_-]{15,}\.eyJ|ep-snowy-cell|npg_[A-Za-z0-9]+|SB-Mid-server-[A-Za-z0-9]+|Mid-server-[A-Za-z0-9]+|biteship_(live|test)\.|re_[A-Za-z0-9]{15,}/;
  const leakJson = secretRegex.test(jsonStr);
  const leakYaml = secretRegex.test(yamlStr);
  const leakMd = secretRegex.test(mdStr);

  console.log("=== GENERATE & VALIDATE SUMMARY ===");
  console.log(`ROUTE_FILES=${routeFiles.length}`);
  console.log(`SCANNED_HANDLERS=${endpoints.length}`);
  console.log(`OPENAPI_HANDLERS=${oaHandlerCount}`);
  console.log(`OPENAPI_YAML_PATHS=${Object.keys(reparsedYaml.paths).length}`);
  console.log(`ZOD_SCHEMAS=${Object.keys(zodJsonSchemas).length} (linked_handlers=${linkedZodCount})`);
  console.log(`POSTMAN_REQUESTS=${postmanItems.length} (matched=${matchedPostmanCount})`);
  console.log(`MISSING_RESPONSES=${missingResp}`);
  console.log(`SECRET_LEAK json=${leakJson} yaml=${leakYaml} md=${leakMd}`);

  if (oaHandlerCount !== endpoints.length + 3 || missingResp > 0 || leakJson || leakYaml || leakMd) {
    process.exit(1);
  }
}

main();
