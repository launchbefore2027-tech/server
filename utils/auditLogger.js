// Centralized audit-logging service.
// ------------------------------------------------------------------
// This is the single place that knows how to build and persist an audit record.
// It is intentionally decoupled from Express so it can be called either from the
// auto-capture middleware (middleware/auditLogger.js) or directly from a
// controller that wants to attach richer before/after context.
//
// Design guarantees:
//  - Writing an audit record NEVER throws into the caller and NEVER blocks the
//    HTTP response (fire-and-forget). An audit failure must not break a real
//    admin operation.
//  - Sensitive data is stripped before persistence.
//  - Payloads are size-capped so a huge request body can't bloat the DB.

import AuditLog from "../models/auditLog.js";

// Keys whose values must never be stored, matched case-insensitively as a
// substring of the key name.
const SENSITIVE_KEY_PATTERN =
  /pass|token|otp|secret|api[-_]?key|authorization|auth|cookie|card|cvv|cvc|pin|ssn|aadhaar|aadhar|account_?number|routing|credential/i;

const REDACTED = "[REDACTED]";
const MAX_STRING_LEN = 2000; // per string field
const MAX_JSON_BYTES = 12 * 1024; // ~12KB cap for any single stored object
const MAX_DEPTH = 6;

/**
 * Deep-clone a value while:
 *  - redacting sensitive keys
 *  - truncating over-long strings
 *  - capping recursion depth and array length
 * Returns a plain JSON-safe structure.
 */
export function sanitizeData(value, depth = 0) {
  if (value === null || value === undefined) return value ?? null;

  const type = typeof value;
  if (type === "string") {
    return value.length > MAX_STRING_LEN
      ? value.slice(0, MAX_STRING_LEN) + "…[truncated]"
      : value;
  }
  if (type === "number" || type === "boolean") return value;
  if (type === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();

  if (depth >= MAX_DEPTH) return "[depth-limit]";

  if (Array.isArray(value)) {
    const capped = value.slice(0, 50).map((v) => sanitizeData(v, depth + 1));
    if (value.length > 50) capped.push(`…[${value.length - 50} more]`);
    return capped;
  }

  if (type === "object") {
    // Skip Buffers / streams / mongoose docs — coerce to a safe marker.
    if (Buffer.isBuffer(value)) return `[binary ${value.length} bytes]`;
    const src =
      typeof value.toObject === "function" ? value.toObject() : value;
    const out = {};
    for (const key of Object.keys(src)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = REDACTED;
        continue;
      }
      out[key] = sanitizeData(src[key], depth + 1);
    }
    return out;
  }

  // functions, symbols, etc.
  return null;
}

/** Enforce a hard byte cap on a sanitized object; returns null-safe result. */
function capSize(obj) {
  if (obj === null || obj === undefined) return null;
  try {
    const json = JSON.stringify(obj);
    if (json.length <= MAX_JSON_BYTES) return obj;
    return {
      _truncated: true,
      _originalBytes: json.length,
      preview: json.slice(0, MAX_JSON_BYTES) + "…[truncated]",
    };
  } catch {
    return { _unserializable: true };
  }
}

// First path segment after /api/admin/ -> canonical module label.
const MODULE_MAP = {
  user: "Users",
  game: "Games",
  product: "Products",
  tournament: "Tournaments",
  ticket: "Tickets",
  orders: "Orders",
  transactions: "Transactions",
  redemptions: "Redemptions",
  "referral-earnings": "Referral Earnings",
  contact: "Contact Messages",
  faq: "FAQs",
  "qr-codes": "QR Codes",
  // appMetaData routes are mounted directly on /api/admin
  "update-app-settings": "Settings",
  "update-metal-prices": "Settings",
  "get-app-metadata": "Settings",
  "activity-logs": "Activity Logs",
};

/**
 * Derive a { module, resource } pair from an admin request path.
 * `path` is expected relative to /api/admin (e.g. "/product/create").
 */
export function deriveModule(pathAfterAdmin) {
  const seg = String(pathAfterAdmin || "")
    .replace(/^\/+/, "")
    .split(/[/?]/)[0]
    .toLowerCase();
  const module = MODULE_MAP[seg] || "Other";
  return { module, resource: module };
}

/**
 * Derive a coarse action type from HTTP method + path keywords.
 * Purely heuristic; falls back to a method-based default. This never fails.
 */
export function deriveAction(method, fullPath) {
  const m = String(method || "").toUpperCase();
  const p = String(fullPath || "").toLowerCase();

  if (/\/login\b/.test(p)) return "LOGIN";
  if (/\/logout\b/.test(p)) return "LOGOUT";

  if (/\/approve\b/.test(p)) return "APPROVE";
  if (/\/reject\b|\/cancel\b/.test(p)) return "REJECT";
  if (/verify/.test(p)) return "VERIFY";
  if (/\/status\b/.test(p)) return "STATUS_CHANGE";
  if (/set-primary|update-app-settings|update-metal-prices/.test(p)) return "CONFIG_UPDATE";

  switch (m) {
    case "POST":
      return /create|add|register/.test(p) ? "CREATE" : "CREATE";
    case "PUT":
    case "PATCH":
      return "UPDATE";
    case "DELETE":
      return "DELETE";
    default:
      return "OTHER";
  }
}

/** Best-effort client IP that respects the trust-proxy setting. */
export function getClientIp(req) {
  return (
    req.ip ||
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    ""
  );
}

/**
 * Persist an audit record. Fire-and-forget: returns immediately, swallows all
 * errors (logged to stderr only). Accepts a partial entry; sensible defaults are
 * applied by the schema.
 */
export function recordAudit(entry = {}) {
  // Do not await — never block the request lifecycle on audit persistence.
  Promise.resolve()
    .then(() => {
      const doc = {
        adminId: entry.adminId || null,
        adminUsername: entry.adminUsername || "unknown",
        adminRole: entry.adminRole || "admin",
        action: entry.action || "OTHER",
        module: entry.module || "Other",
        resource: entry.resource || "",
        resourceId: entry.resourceId != null ? String(entry.resourceId) : null,
        description: entry.description || "",
        previousValues: capSize(entry.previousValues ?? null),
        newValues: capSize(entry.newValues ?? null),
        method: entry.method || "",
        endpoint: entry.endpoint || "",
        ipAddress: entry.ipAddress || "",
        userAgent: entry.userAgent ? String(entry.userAgent).slice(0, 512) : "",
        statusCode: entry.statusCode ?? null,
        success: entry.success !== undefined ? entry.success : true,
        errorMessage: entry.errorMessage ? String(entry.errorMessage).slice(0, 1000) : null,
        metadata: capSize(entry.metadata ?? null),
      };
      return AuditLog.create(doc);
    })
    .catch((err) => {
      // Never surface audit failures to the caller/client.
      console.error("[auditLogger] failed to persist audit record:", err?.message);
    });
}

export default { recordAudit, sanitizeData, deriveModule, deriveAction, getClientIp };
