import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { createAuditLog, type AuditActionType } from "@/lib/auditLog";
import {
  RATE_LIMIT_POLICIES,
  resolveRateLimitPolicy,
  type RateLimitTier,
} from "@/lib/config/rate-limit-policy";
import { decodeRfc7519Jwt } from "@/lib/jwt-rfc7519";
import {
  buildRateLimitHeaders,
  checkRateLimit,
  getClientIp,
} from "@/lib/rate-limit";
import { reportServerError } from "@/lib/server-error-report";

// Konfigurasi opsional per route untuk entitas audit, tier rate limit, dan perilaku logging
export interface ApiGuardOptions {
  entity?: string;
  rateLimitTier?: RateLimitTier;
  skipSuccessAudit?: boolean;
  defaultAction?: AuditActionType;
}

// Metadata audit tambahan yang dapat ditempelkan handler ke objek Response tanpa mengubah header publik
export interface GuardAuditOverride {
  entity?: string;
  entityId?: string | null;
  action?: AuditActionType;
  userId?: string | null;
  actorRole?: string | null;
  oldValue?: Prisma.InputJsonValue | null;
  newValue?: Prisma.InputJsonValue | null;
  skipAudit?: boolean;
}

const auditOverrides = new WeakMap<Response, GuardAuditOverride>();

// Menempelkan metadata audit (seperti entityId atau reasonCode) ke Response untuk dibaca withApiGuard
export function annotateAudit<T extends Response>(
  response: T,
  override: GuardAuditOverride,
): T {
  const existing = auditOverrides.get(response);
  auditOverrides.set(response, existing ? { ...existing, ...override } : override);
  return response;
}

interface ResolvedActor {
  userId: string | null;
  actorRole: string;
}

// Mengekstrak token JWT dari header Authorization Bearer atau cookie sesi NextAuth
function extractTokenFromRequest(request: Request): string | null {
  const authHeader = request?.headers?.get?.("authorization");
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  const cookieHeader = request?.headers?.get?.("cookie");
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex === -1) continue;
    const name = pair.slice(0, eqIndex).trim();
    if (
      name === "__Secure-next-auth.session-token" ||
      name === "next-auth.session-token"
    ) {
      const rawValue = pair.slice(eqIndex + 1).trim();
      if (!rawValue) continue;
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }

  return null;
}

// Mengidentifikasi userId dan role secara pasif tanpa memblokir request anonim
async function resolveActorFromRequest(
  request: Request,
): Promise<ResolvedActor> {
  const token = extractTokenFromRequest(request);
  const secret = process.env.NEXTAUTH_SECRET;
  if (!token || !secret) {
    return { userId: null, actorRole: "ANONYMOUS" };
  }

  const decoded = await decodeRfc7519Jwt({ token, secret });
  if (!decoded) {
    return { userId: null, actorRole: "ANONYMOUS" };
  }

  const userId =
    (typeof decoded.id === "string" && decoded.id.trim()) ||
    (typeof decoded.sub === "string" && decoded.sub.trim()) ||
    null;
  const actorRole =
    typeof decoded.role === "string" && decoded.role.trim()
      ? decoded.role.trim().toUpperCase()
      : userId
        ? "AUTHENTICATED"
        : "ANONYMOUS";

  return { userId, actorRole };
}

// Mengekstrak pathname URL secara aman termasuk untuk request mock tanpa properti url
function resolveRequestPathname(request: Request): string {
  if (!request.url) {
    return "/api/unknown";
  }
  try {
    return new URL(request.url, "http://localhost").pathname;
  } catch {
    return "/api/unknown";
  }
}

const PRIORITY_PARAM_KEYS = [
  "id",
  "productId",
  "orderId",
  "userId",
  "couponId",
  "stockId",
  "shipmentId",
  "harvestId",
  "preorderId",
];

// Mengambil ID record dari parameter route dinamis bila menargetkan satu record, atau null untuk koleksi/non-record
async function resolveEntityId(context: unknown): Promise<string | null> {
  if (context && typeof context === "object" && "params" in context) {
    try {
      const rawParams = await (context as { params?: unknown }).params;
      if (
        rawParams &&
        typeof rawParams === "object" &&
        !Array.isArray(rawParams)
      ) {
        const record = rawParams as Record<string, unknown>;
        for (const key of PRIORITY_PARAM_KEYS) {
          const val = record[key];
          if (typeof val === "string" && val.trim()) {
            return val.trim().slice(0, 100);
          }
        }
        for (const val of Object.values(record)) {
          if (typeof val === "string" && val.trim()) {
            return val.trim().slice(0, 100);
          }
        }
      }
    } catch {
      // Abaikan jika params gagal dibaca dan kembalikan null
    }
  }

  return null;
}

// Menyusun detail alasan standar untuk respons 401, 403, dan 404 tanpa menyimpan payload mentah
function buildDefaultFailureDetail(
  statusCode: number,
  entity: string,
  actorRole: string,
): Prisma.InputJsonValue | null {
  if (statusCode === 401) {
    return {
      reasonCode: "UNAUTHENTICATED",
      category: "AUTHENTICATION",
      actorRole,
    };
  }
  if (statusCode === 403) {
    return {
      reasonCode: "FORBIDDEN_ROLE",
      category: "AUTHORIZATION",
      actorRole,
    };
  }
  if (statusCode === 404) {
    return {
      reasonCode:
        entity === "Endpoint" ? "ENDPOINT_NOT_FOUND" : "RECORD_NOT_FOUND",
    };
  }
  return null;
}

// Menentukan nama entitas audit default dari segmen pertama path URL
function inferEntityFromPath(pathname: string): string {
  const segments = pathname
    .replace(/^\/api\/?/, "")
    .split("/")
    .filter(Boolean);
  if (segments.length === 0) {
    return "API";
  }
  return segments[0].slice(0, 50);
}

// Memetakan kombinasi method HTTP dan status code ke nilai enum AuditAction
function resolveAuditAction(
  method: string,
  statusCode: number,
  defaultAction?: AuditActionType,
): AuditActionType {
  if (statusCode === 429) return "RATE_LIMITED";
  if (statusCode === 401 || statusCode === 403) return "AUTH_FAILURE";
  if (statusCode === 404) return "NOT_FOUND";
  if (statusCode >= 500) return "SERVER_ERROR";
  if (defaultAction) return defaultAction;

  switch (method) {
    case "POST":
      return "CREATE";
    case "PUT":
    case "PATCH":
      return "UPDATE";
    case "DELETE":
      return "DELETE";
    default:
      return "READ";
  }
}

// Menempelkan header tambahan ke Response secara aman termasuk saat header bersifat immutable
function attachHeaders(
  response: Response,
  headers: Record<string, string>,
): Response {
  const entries = Object.entries(headers);
  if (entries.length === 0) {
    return response;
  }

  try {
    for (const [key, value] of entries) {
      response.headers.set(key, value);
    }
    return response;
  } catch {
    const clonedHeaders = new Headers(response.headers);
    for (const [key, value] of entries) {
      clonedHeaders.set(key, value);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: clonedHeaders,
    });
  }
}

// Membungkus route handler API dengan rate limit bertingkat, resolusi aktor pasif, dan audit logging terpusat
export function withApiGuard<TRequest extends Request = Request>(
  handler: (request: TRequest) => Promise<Response> | Response,
  options?: ApiGuardOptions,
): (request: TRequest) => Promise<Response>;

export function withApiGuard<TContext, TRequest extends Request = Request>(
  handler: (
    request: TRequest,
    context: TContext,
  ) => Promise<Response> | Response,
  options?: ApiGuardOptions,
): (request: TRequest, context: TContext) => Promise<Response>;

export function withApiGuard<
  TContext = undefined,
  TRequest extends Request = Request,
>(
  handler: (
    request: TRequest,
    context: TContext,
  ) => Promise<Response> | Response,
  options: ApiGuardOptions = {},
): (request: TRequest, context: TContext) => Promise<Response> {
  return async (request: TRequest, context: TContext): Promise<Response> => {
    const startedAt = Date.now();
    const pathname = resolveRequestPathname(request);
    const method = (request.method || "GET").toUpperCase();
    const ip = getClientIp(request);
    const userAgent = request?.headers?.get?.("user-agent") ?? null;
    const entity = options.entity ?? inferEntityFromPath(pathname);
    const defaultEntityId = await resolveEntityId(context);

    const actor = await resolveActorFromRequest(request);

    const policy =
      options.rateLimitTier === "EXEMPT"
        ? null
        : options.rateLimitTier
          ? RATE_LIMIT_POLICIES[options.rateLimitTier]
          : resolveRateLimitPolicy(method, pathname);

    let rateLimitHeaders: Record<string, string> = {};

    if (policy) {
      const rateLimitKey = `api:${policy.tier}:${actor.userId ?? ip}`;
      const rateResult = checkRateLimit(
        rateLimitKey,
        policy.maxRequests,
        policy.windowMs,
      );
      rateLimitHeaders = buildRateLimitHeaders(rateResult);

      if (!rateResult.allowed) {
        await createAuditLog({
          userId: actor.userId,
          action: "RATE_LIMITED",
          entity,
          entityId: defaultEntityId,
          newValue: {
            reasonCode: "RATE_LIMIT_EXCEEDED",
            tier: policy.tier,
            limit: rateResult.limit,
            retryAfterSec: rateResult.retryAfterSec,
          },
          ipAddress: ip,
          userAgent,
          method,
          path: pathname,
          statusCode: 429,
          isSuccess: false,
          durationMs: Date.now() - startedAt,
          actorRole: actor.actorRole,
        });

        return NextResponse.json(
          {
            success: false,
            message: "Terlalu banyak permintaan. Silakan coba lagi nanti.",
          },
          { status: 429, headers: rateLimitHeaders },
        );
      }
    }

    let response: Response;
    try {
      response = await handler(request, context);
    } catch (error) {
      if (error instanceof NextResponse) {
        response = error;
      } else {
        reportServerError(
          `Unhandled API error [${method} ${pathname}]:`,
          error,
        );
        response = NextResponse.json(
          {
            success: false,
            message: "Terjadi kesalahan internal server",
          },
          { status: 500 },
        );
      }
    }

    const statusCode = response.status;
    const isSuccess = statusCode >= 200 && statusCode < 400;
    const durationMs = Date.now() - startedAt;
    const override = auditOverrides.get(response);
    const finalEntity = override?.entity ?? entity;
    const finalEntityId =
      override && "entityId" in override
        ? (override.entityId ?? null)
        : defaultEntityId;
    const finalUserId =
      override && "userId" in override ? (override.userId ?? null) : actor.userId;
    const finalActorRole =
      override && "actorRole" in override
        ? (override.actorRole ?? "ANONYMOUS")
        : actor.actorRole;
    const finalAction =
      override?.action ??
      resolveAuditAction(method, statusCode, options.defaultAction);
    const finalNewValue =
      override && "newValue" in override
        ? (override.newValue ?? null)
        : buildDefaultFailureDetail(statusCode, finalEntity, finalActorRole);

    const shouldWriteAudit =
      !override?.skipAudit && !(isSuccess && options.skipSuccessAudit);
    if (shouldWriteAudit) {
      await createAuditLog({
        userId: finalUserId,
        action: finalAction,
        entity: finalEntity,
        entityId: finalEntityId,
        oldValue: override?.oldValue ?? null,
        newValue: finalNewValue,
        ipAddress: ip,
        userAgent,
        method,
        path: pathname,
        statusCode,
        isSuccess,
        durationMs,
        actorRole: finalActorRole,
      });
    }

    return attachHeaders(response, rateLimitHeaders);
  };
}
