// Kategori kebijakan rate limit berdasarkan sensitivitas endpoint API
export type RateLimitTier = "AUTH" | "UPLOAD" | "MUTATION" | "READ" | "EXEMPT";

export interface RateLimitPolicy {
  tier: Exclude<RateLimitTier, "EXEMPT">;
  maxRequests: number;
  windowMs: number;
}

// Konfigurasi batas permintaan default per tier (per 60 detik)
export const RATE_LIMIT_POLICIES: Record<
  Exclude<RateLimitTier, "EXEMPT">,
  RateLimitPolicy
> = {
  AUTH: {
    tier: "AUTH",
    maxRequests: 10,
    windowMs: 60_000,
  },
  UPLOAD: {
    tier: "UPLOAD",
    maxRequests: 30,
    windowMs: 60_000,
  },
  MUTATION: {
    tier: "MUTATION",
    maxRequests: 60,
    windowMs: 60_000,
  },
  READ: {
    tier: "READ",
    maxRequests: 120,
    windowMs: 60_000,
  },
};

// Menentukan kebijakan rate limit berdasarkan method HTTP dan path endpoint
export function resolveRateLimitPolicy(
  method: string,
  pathname: string,
): RateLimitPolicy | null {
  if (
    pathname.startsWith("/api/webhook/") ||
    pathname.startsWith("/api/cron/")
  ) {
    return null;
  }

  const normalizedMethod = method.toUpperCase();

  if (pathname.startsWith("/api/auth/")) {
    if (normalizedMethod === "GET" || normalizedMethod === "HEAD") {
      return RATE_LIMIT_POLICIES.READ;
    }
    return RATE_LIMIT_POLICIES.AUTH;
  }

  if (pathname === "/api/upload" || pathname.startsWith("/api/upload/")) {
    return RATE_LIMIT_POLICIES.UPLOAD;
  }

  if (normalizedMethod === "GET" || normalizedMethod === "HEAD") {
    return RATE_LIMIT_POLICIES.READ;
  }

  return RATE_LIMIT_POLICIES.MUTATION;
}
