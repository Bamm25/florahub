import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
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

type AccessLogLevel = "INFO" | "WARN" | "ERROR";

interface AccessLogEntry {
  timestamp: string;
  level: AccessLogLevel;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  error?: string;
}

function resolveAccessLogLevel(statusCode: number): AccessLogLevel {
  if (statusCode >= 500) return "ERROR";
  if (statusCode >= 400) return "WARN";
  return "INFO";
}

function sanitizeErrorMessage(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return cleaned.length > 200 ? `${cleaned.slice(0, 197)}...` : cleaned;
}

async function extractSafeErrorMessage(
  response: Response,
  fallback?: string | null,
): Promise<string | undefined> {
  if (response.status < 400) return undefined;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.toLowerCase().includes("application/json")) {
    try {
      const payload = (await response.clone().json()) as {
        message?: unknown;
        error?: unknown;
      };
      if (typeof payload?.message === "string") {
        const msg = sanitizeErrorMessage(payload.message);
        if (msg) return msg;
      }
      if (typeof payload?.error === "string") {
        const msg = sanitizeErrorMessage(payload.error);
        if (msg) return msg;
      }
    } catch {
      // Abaikan body non-JSON atau gagal di-clone
    }
  }
  return sanitizeErrorMessage(fallback);
}

// Menulis satu baris JSON access log ke console (dan file lokal opsional hanya di luar production/serverless)
function emitAccessLog(params: {
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  error?: string;
}): void {
  const level = resolveAccessLogLevel(params.statusCode);
  const entry: AccessLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    method: params.method,
    path: params.path,
    statusCode: params.statusCode,
    durationMs: Math.max(0, Math.round(params.durationMs)),
    ...(params.error ? { error: params.error } : {}),
  };
  const line = JSON.stringify(entry);

  if (level === "ERROR") {
    console.error(line);
  } else if (level === "WARN") {
    console.warn(line);
  } else {
    console.log(line);
  }

  if (
    process.env.NODE_ENV !== "production" &&
    !process.env.VERCEL &&
    process.env.API_LOG_TO_FILE === "true"
  ) {
    const logDir = path.join(process.cwd(), "logs");
    const logFile = path.join(logDir, "api-access.log");
    void mkdir(logDir, { recursive: true })
      .then(() => appendFile(logFile, `${line}\n`, "utf8"))
      .catch(() => {
        // Kegagalan penulisan file log lokal tidak boleh menggagalkan request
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
        const rateDurationMs = Date.now() - startedAt;
        const rateMessage = "Terlalu banyak permintaan. Silakan coba lagi nanti.";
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
          durationMs: rateDurationMs,
          actorRole: actor.actorRole,
        });

        emitAccessLog({
          method,
          path: pathname,
          statusCode: 429,
          durationMs: rateDurationMs,
          error: rateMessage,
        });

        return NextResponse.json(
          {
            success: false,
            message: rateMessage,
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

    const fallbackErrorReason =
      finalNewValue &&
      typeof finalNewValue === "object" &&
      !Array.isArray(finalNewValue) &&
      typeof (finalNewValue as { reasonCode?: unknown }).reasonCode === "string"
        ? (finalNewValue as { reasonCode: string }).reasonCode
        : undefined;
    const errorMessage = await extractSafeErrorMessage(
      response,
      fallbackErrorReason,
    );
    emitAccessLog({
      method,
      path: pathname,
      statusCode,
      durationMs,
      error: errorMessage,
    });

    return attachHeaders(response, rateLimitHeaders);
  };
}
