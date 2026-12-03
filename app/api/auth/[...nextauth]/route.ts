import { authOptions } from "@/lib/auth";
import { annotateAudit, withApiGuard } from "@/lib/middleware/withApiGuard";
import NextAuth from "next-auth";

// Inisialisasi route handler otentikasi NextAuth
const handler = NextAuth(authOptions);

type NextAuthRouteContext = {
  params: Promise<{ nextauth: string[] }>;
};

// Menjalankan handler NextAuth dan menyesuaikan metadata audit untuk login/logout
async function nextAuthHandler(
  request: Request,
  context: NextAuthRouteContext,
): Promise<Response> {
  const response = (await handler(request, context)) as Response;
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (
    request.method.toUpperCase() === "POST" &&
    response.status >= 200 &&
    response.status < 400
  ) {
    if (pathname.endsWith("/callback/credentials")) {
      return annotateAudit(response, { skipAudit: true });
    }
    if (pathname.endsWith("/signout")) {
      return annotateAudit(response, { action: "LOGOUT", entity: "User" });
    }
  }
  return response;
}

export const GET = withApiGuard(nextAuthHandler, {
  entity: "Auth",
  rateLimitTier: "READ",
});

export const POST = withApiGuard(nextAuthHandler, {
  entity: "Auth",
  rateLimitTier: "AUTH",
});
