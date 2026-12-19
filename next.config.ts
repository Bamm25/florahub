import type { NextConfig } from "next";
import path from "node:path";

function resolveR2Patterns() {
  const patterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [
    { protocol: "https", hostname: "images.unsplash.com" },
    { protocol: "https", hostname: "**.r2.dev" },
    { protocol: "https", hostname: "**.r2.cloudflarestorage.com" },
  ];
  const r2PublicUrl = process.env.R2_PUBLIC_URL?.trim();
  if (r2PublicUrl) {
    try {
      const parsed = new URL(r2PublicUrl);
      if (parsed.protocol === "https:" && parsed.hostname) {
        patterns.unshift({ protocol: "https", hostname: parsed.hostname });
      }
    } catch {
      // Abaikan R2_PUBLIC_URL tidak valid saat build konfigurasi
    }
  }
  return patterns;
}

function resolveR2Origin(): string | null {
  const r2PublicUrl = process.env.R2_PUBLIC_URL?.trim();
  if (!r2PublicUrl) return null;
  try {
    const parsed = new URL(r2PublicUrl);
    return parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

function buildPageCspReportOnly(): string {
  const imgSources = [
    "'self'",
    "data:",
    "blob:",
    "https://images.unsplash.com",
    "https://*.r2.dev",
    "https://*.r2.cloudflarestorage.com",
  ];
  const r2Origin = resolveR2Origin();
  if (r2Origin && !imgSources.includes(r2Origin)) {
    imgSources.push(r2Origin);
  }

  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://app.sandbox.midtrans.com https://app.midtrans.com https://snap-assets.al-pc-id-b.cdn.gtflabs.io https://pay.google.com",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSources.join(" ")}`,
    "font-src 'self' data:",
    "connect-src 'self' https://app.sandbox.midtrans.com https://app.midtrans.com https://api.sandbox.midtrans.com https://api.midtrans.com https://pay.google.com",
    "frame-src 'self' https://app.sandbox.midtrans.com https://app.midtrans.com https://pay.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const API_JSON_CSP =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Endpoint label pengiriman merender HTML cetak (inline style + window.print)
const API_LABEL_HTML_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

// Halaman API Reference (/api-docs) memuat aset Scalar API Reference dari CDN jsDelivr
const SWAGGER_DOCS_CSP_REPORT_ONLY =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.scalar.com https://fonts.googleapis.com; img-src 'self' data: blob: https://cdn.jsdelivr.net; font-src 'self' data: https://cdn.jsdelivr.net https://fonts.scalar.com https://fonts.gstatic.com; connect-src 'self' http://localhost:* http://127.0.0.1:* https://cdn.jsdelivr.net; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(__dirname),
  experimental: {
    agentUpgrade: "security",
  },
  images: {
    remotePatterns: resolveR2Patterns(),
  },
  async headers() {
    const pageCspReportOnly = buildPageCspReportOnly();
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        // Halaman UI memakai Report-Only agar tidak memutus hydration Next.js, Midtrans Snap, atau gambar R2
        source: "/",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: pageCspReportOnly,
          },
        ],
      },
      {
        source: "/((?!api(?:/|$)).+)",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: pageCspReportOnly,
          },
        ],
      },
      {
        source: "/api-docs",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: SWAGGER_DOCS_CSP_REPORT_ONLY,
          },
        ],
      },
      {
        // Endpoint API JSON memakai CSP enforcing ketat
        source: "/api/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: API_JSON_CSP,
          },
        ],
      },
      {
        source: "/api/florist/shipments/:id/label",
        headers: [
          {
            key: "Content-Security-Policy",
            value: API_LABEL_HTML_CSP,
          },
        ],
      },
      {
        source: "/api/supplier/shipments/:id/label",
        headers: [
          {
            key: "Content-Security-Policy",
            value: API_LABEL_HTML_CSP,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
