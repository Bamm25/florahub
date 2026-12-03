import { APP_URL, PUBLIC_SITE_URL } from "../config/domain";

// Menormalisasi format origin (hapus spasi dan trailing slash)
function normalizeOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

// Mengembalikan whitelist origin yang diizinkan mengakses API
export function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();

  if (APP_URL) allowed.add(normalizeOrigin(APP_URL));
  if (PUBLIC_SITE_URL) allowed.add(normalizeOrigin(PUBLIC_SITE_URL));

  const envOrigins = process.env.CORS_ALLOWED_ORIGINS;
  if (envOrigins) {
    for (const item of envOrigins.split(",")) {
      const normalized = normalizeOrigin(item);
      if (normalized) allowed.add(normalized);
    }
  }

  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
  }
  return allowed;
}

// Mengecek apakah origin permintaan termasuk same-origin yang sah atau berada dalam whitelist CORS
export function isOriginAllowed(
  origin: string | null,
  requestOrigin?: string | null,
): boolean {
  if (!origin) {
    return true;
  }

  const normalizedOrigin = normalizeOrigin(origin);
  if (requestOrigin) {
    const normalizedRequestOrigin = normalizeOrigin(requestOrigin);
    if (
      /^https?:\/\//i.test(normalizedRequestOrigin) &&
      normalizedOrigin === normalizedRequestOrigin
    ) {
      return true;
    }
  }

  return getAllowedOrigins().has(normalizedOrigin);
}

// Membentuk header respons CORS untuk origin yang tervalidasi
export function buildCorsHeaders(
  origin: string | null,
  requestOrigin?: string | null,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Requested-With",
    "Access-Control-Expose-Headers":
      "X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };

  if (origin && isOriginAllowed(origin, requestOrigin)) {
    headers["Access-Control-Allow-Origin"] = normalizeOrigin(origin);
    headers["Access-Control-Allow-Credentials"] = "true";
  }

  return headers;
}
