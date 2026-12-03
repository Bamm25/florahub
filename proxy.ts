import { NextRequest, NextResponse } from "next/server";
import { decodeRfc7519Jwt } from "@/lib/jwt-rfc7519";
import { buildCorsHeaders, isOriginAllowed } from "./lib/security/cors";

const SESSION_COOKIE_NAMES = [
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
];

// Memetakan prefix rute portal ke peran yang diwajibkan
function getRoleRequirement(pathname: string): string | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return "ADMIN";
  }
  if (pathname === "/florist" || pathname.startsWith("/florist/")) {
    return "FLORIST";
  }
  if (pathname === "/supplier" || pathname.startsWith("/supplier/")) {
    return "SUPPLIER";
  }
  return null;
}

// Proxy permintaan untuk kebijakan CORS API serta autentikasi & RBAC halaman portal
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Penanganan CORS dan preflight OPTIONS untuk seluruh endpoint API
  if (pathname.startsWith("/api/")) {
    const origin = request.headers.get("origin");
    const requestOrigin = request.nextUrl.origin;
    const allowed = isOriginAllowed(origin, requestOrigin);

    if (request.method === "OPTIONS") {
      if (!allowed) {
        return NextResponse.json(
          {
            success: false,
            message: "Origin tidak diizinkan oleh kebijakan CORS",
          },
          { status: 403, headers: { Vary: "Origin" } },
        );
      }
      return new NextResponse(null, {
        status: 204,
        headers: buildCorsHeaders(origin, requestOrigin),
      });
    }

    if (origin && !allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Origin tidak diizinkan oleh kebijakan CORS",
        },
        { status: 403, headers: { Vary: "Origin" } },
      );
    }

    const response = NextResponse.next();
    for (const [key, value] of Object.entries(
      buildCorsHeaders(origin, requestOrigin),
    )) {
      response.headers.set(key, value);
    }
    return response;
  }

  // Proteksi sesi JWT dan izin peran untuk halaman UI
  const sessionToken = SESSION_COOKIE_NAMES.map(
    (name) => request.cookies.get(name)?.value,
  ).find(Boolean);

  const decoded = sessionToken
    ? await decodeRfc7519Jwt({
        token: sessionToken,
        secret: process.env.NEXTAUTH_SECRET || "",
      })
    : null;

  const decodedActive =
    decoded &&
    (decoded as { isActive?: unknown }).isActive !== false &&
    typeof decoded.sub === "string" &&
    decoded.sub.length > 0;

  if (!decoded || !decodedActive) {
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  const requiredRole = getRoleRequirement(pathname);
  if (requiredRole && decoded.role !== requiredRole) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

// Pola rute API dan halaman yang melewati proxy
export const config = {
  matcher: [
    "/api/:path*",
    "/admin/:path*",
    "/florist/:path*",
    "/supplier/:path*",
    "/checkout/:path*",
    "/orders/:path*",
    "/profile/:path*",
    "/notifications/:path*",
  ],
};