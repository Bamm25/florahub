import { reportServerError } from "@/lib/server-error-report";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

const SENSITIVE_AUDIT_KEYS = new Set([
  "password",
  "token",
  "secret",
  "accesstoken",
  "refreshtoken",
  "paymenturl",
  "paymentproof",
  "depositproof",
  "finalproof",
  "biteshiplabelurl",
  "email",
  "phone",
  "fulladdress",
]);

function isSensitiveKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  return (
    SENSITIVE_AUDIT_KEYS.has(normalized) ||
    normalized.endsWith("password") ||
    normalized.endsWith("token") ||
    normalized.endsWith("secret")
  );
}

/**
 * Membersihkan payload oldValue / newValue secara rekursif agar kredensial, token,
 * tautan internal, dan PII sensitif tidak pernah tersimpan atau terbaca mentah.
 */
export function sanitizeAuditPayload(
  value: unknown,
): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditPayload(item));
  }

  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    const sanitized: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, nestedValue] of entries) {
      if (isSensitiveKey(key)) {
        sanitized[key] = "[REDACTED]";
      } else {
        sanitized[key] = sanitizeAuditPayload(nestedValue);
      }
    }
    return sanitized as Prisma.InputJsonValue;
  }

  return String(value);
}

// Daftar aksi audit yang valid sesuai enum AuditAction di Prisma
export type AuditActionType =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "LOGIN"
  | "LOGOUT"
  | "PAYMENT"
  | "READ"
  | "FAILED_LOGIN"
  | "AUTH_FAILURE"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "SERVER_ERROR"
  | "SECURITY_ALERT";

// Parameter penulisan log audit termasuk metadata HTTP opsional dari middleware
export interface CreateAuditLogInput {
  userId?: string | null;
  action: AuditActionType;
  entity: string;
  entityId?: string | null;
  oldValue?: Prisma.InputJsonValue | null;
  newValue?: Prisma.InputJsonValue | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  isSuccess?: boolean;
  durationMs?: number | null;
  actorRole?: string | null;
}

// Menormalisasi path request tanpa query string atau fragmen agar aman disimpan di audit log
export function normalizeAuditPath(rawPath?: string | null): string | null {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;

  let cleanPath = trimmed;
  if (/^https?:\/\//i.test(cleanPath)) {
    try {
      cleanPath = new URL(cleanPath).pathname;
    } catch {
      cleanPath = cleanPath.split(/[?#]/)[0] ?? "";
    }
  } else {
    cleanPath = cleanPath.split(/[?#]/)[0] ?? "";
  }

  return cleanPath.trim().slice(0, 255) || null;
}

// Mencatat aktivitas audit ke PostgreSQL dengan sanitasi payload dan normalisasi metadata
export async function createAuditLog({
  userId,
  action,
  entity,
  entityId,
  oldValue,
  newValue,
  ipAddress,
  userAgent,
  method,
  path,
  statusCode,
  isSuccess,
  durationMs,
  actorRole,
}: CreateAuditLogInput): Promise<void> {
  if (!action || !entity || !entity.trim()) {
    reportServerError("createAuditLog: Missing required fields");
    return;
  }

  const safeOldValue = sanitizeAuditPayload(oldValue);
  const safeNewValue = sanitizeAuditPayload(newValue);

  const normalizedEntityId =
    typeof entityId === "string" && entityId.trim()
      ? entityId.trim().slice(0, 100)
      : null;
  const normalizedIp = ipAddress
    ? ipAddress.split(",")[0]?.trim().slice(0, 45) || null
    : null;
  const normalizedMethod = method
    ? method.trim().toUpperCase().slice(0, 10) || null
    : null;
  const normalizedPath = normalizeAuditPath(path);
  const normalizedActorRole = actorRole
    ? actorRole.trim().toUpperCase().slice(0, 20) || null
    : null;
  const normalizedStatusCode =
    typeof statusCode === "number" && Number.isFinite(statusCode)
      ? Math.trunc(statusCode)
      : null;
  const normalizedDurationMs =
    typeof durationMs === "number" && Number.isFinite(durationMs)
      ? Math.max(0, Math.round(durationMs))
      : null;
  const resolvedSuccess =
    typeof isSuccess === "boolean"
      ? isSuccess
      : normalizedStatusCode !== null
        ? normalizedStatusCode >= 200 && normalizedStatusCode < 400
        : true;

  if (typeof prisma?.auditLog?.create !== "function") {
    return;
  }

  try {
    await prisma.auditLog.create({
      data: {
        userId: userId || null,
        action,
        entity: entity.trim().slice(0, 50),
        entityId: normalizedEntityId,
        oldValue: safeOldValue ?? Prisma.JsonNull,
        newValue: safeNewValue ?? Prisma.JsonNull,
        ipAddress: normalizedIp,
        userAgent: userAgent ? userAgent.slice(0, 500) : null,
        method: normalizedMethod,
        path: normalizedPath,
        statusCode: normalizedStatusCode,
        isSuccess: resolvedSuccess,
        durationMs: normalizedDurationMs,
        actorRole: normalizedActorRole,
      },
    });
  } catch (error) {
    reportServerError("Failed to create audit log:", error);
  }
}
