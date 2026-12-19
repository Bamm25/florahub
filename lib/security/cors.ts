// Menormalisasi format origin (hapus spasi, trailing slash, dan ambil origin valid http/https)
function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed || trimmed === "*") {
    return "";
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
    return "";
  } catch {
    return trimmed;
  }
}

function addNormalizedOrigin(target: Set<string>, raw?: string): void {
  if (!raw) return;
  const normalized = normalizeOrigin(raw);
  if (normalized) {
    target.add(normalized);
  }
}

// Mengembalikan whitelist origin yang diizinkan mengakses API dari environment
export function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();

  addNormalizedOrigin(allowed, process.env.NEXT_PUBLIC_APP_URL);
  addNormalizedOrigin(allowed, process.env.NEXTAUTH_URL);

  const envOrigins = process.env.CORS_ALLOWED_ORIGINS;
  if (envOrigins) {
    for (const item of envOrigins.split(",")) {
      addNormalizedOrigin(allowed, item);
    }
  }

  // Origin lokal hanya diizinkan di luar production (tidak di-hardcode untuk production)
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
