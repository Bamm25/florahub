import { readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveActiveOrigin(request: Request): string {
  const host = request.headers.get("host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (host) {
    const proto =
      forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : request.url.startsWith("https://")
          ? "https"
          : "http";
    return `${proto}://${host}`;
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return "http://localhost:3000";
  }
}

// Menyajikan docs/api/openapi.json dengan server aktif saja agar Try-it-out tidak pernah salah mengarah ke production
export async function GET(request: Request) {
  try {
    const specPath = path.join(process.cwd(), "docs", "api", "openapi.json");
    const raw = readFileSync(specPath, "utf8");
    const spec = JSON.parse(raw) as {
      servers?: Array<{ url: string; description?: string }>;
      [key: string]: unknown;
    };

    const activeOrigin = resolveActiveOrigin(request);
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(
      activeOrigin,
    );

    spec.servers = [
      {
        url: activeOrigin,
        description: isLocal
          ? "Local Development Server"
          : "Active Server",
      },
    ];

    return NextResponse.json(spec, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "File spesifikasi OpenAPI (docs/api/openapi.json) tidak ditemukan",
      },
      { status: 404 },
    );
  }
}
