// Auto-capture audit middleware.
// ------------------------------------------------------------------
// Mounted once on the whole /api/admin surface. For every *mutating* admin
// request it records exactly what happened on the server, AFTER the response is
// finished, so the audit reflects the real outcome (success vs failure) rather
// than a frontend intention.
//
// It is deliberately generic so that adding a new admin endpoint requires ZERO
// audit wiring — the action is captured automatically. Controllers that want
// richer before/after diffs can still call recordAudit() directly.
//
// Guarantees:
//  - Never blocks or alters the response (only reads status + a shallow copy of
//    the JSON body, then writes asynchronously).
//  - Never throws into the request pipeline.

import {
  recordAudit,
  sanitizeData,
  deriveModule,
  deriveAction,
  getClientIp,
} from "../utils/auditLogger.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Paths (relative to /api/admin) that must NOT be audited as admin actions.
const SKIP_PREFIXES = [
  "/add-transaction-msg", // machine-to-machine (Android app), not an admin
  "/activity-logs", // reading/managing the audit trail itself (GET only anyway)
];

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

/** Pull a resource id out of a path relative to /api/admin. */
function extractResourceId(pathAfterAdmin) {
  const segments = String(pathAfterAdmin || "")
    .split(/[/?]/)
    .filter(Boolean);
  // Prefer an explicit Mongo ObjectId anywhere in the path.
  const oid = segments.find((s) => OBJECT_ID_RE.test(s));
  if (oid) return oid;
  // Fallback: /module/:id shape where :id is the 2nd segment and not a keyword.
  if (segments.length >= 2 && !/^(create|list|public|dashboard|analytics|summary-by-user|dashboard-stats|all)$/i.test(segments[1])) {
    return segments[1];
  }
  return null;
}

function buildDescription({ action, module, resourceId, success }) {
  const base =
    action === "LOGIN"
      ? `Admin login`
      : action === "LOGOUT"
      ? `Admin logout`
      : `${action} ${module}`;
  const withId = resourceId ? `${base} (${resourceId})` : base;
  return success ? withId : `${withId} — failed`;
}

export function auditLogger(req, res, next) {
  try {
    const method = req.method.toUpperCase();

    // Only meaningful, state-changing operations are audited.
    if (!MUTATING_METHODS.has(method)) return next();

    // req.path here is relative to the /api/admin mount point.
    const pathAfterAdmin = req.path || "";
    if (SKIP_PREFIXES.some((p) => pathAfterAdmin.startsWith(p))) return next();

    // Capture the request body NOW (before controllers mutate it), sanitized.
    // For multipart uploads, multer runs after this middleware, so we also
    // re-read req.body at finish time as a fallback.
    const earlyBody = sanitizeData(req.body);

    // Non-invasively capture the JSON response payload so we can extract an
    // error message on failure and a created resource id on success.
    const originalJson = res.json.bind(res);
    res.json = (payload) => {
      try {
        res.locals.__auditResponse = payload;
      } catch {
        /* ignore */
      }
      return originalJson(payload);
    };

    res.on("finish", () => {
      try {
        const statusCode = res.statusCode;
        const success = statusCode < 400;
        const action = deriveAction(method, pathAfterAdmin);
        let { module, resource } = deriveModule(pathAfterAdmin);
        // Authentication events live under /user/* but belong to the Auth module.
        if (action === "LOGIN" || action === "LOGOUT") {
          module = "Auth";
          resource = "Auth";
        }

        const respPayload = res.locals.__auditResponse;
        let resourceId =
          action === "LOGIN" || action === "LOGOUT" ? null : extractResourceId(pathAfterAdmin);
        // On create, the id often only exists in the response.
        if (!resourceId && respPayload && typeof respPayload === "object") {
          resourceId =
            respPayload?.data?._id ||
            respPayload?.data?.id ||
            respPayload?._id ||
            null;
        }

        const errorMessage =
          !success && respPayload && typeof respPayload === "object"
            ? respPayload.message || respPayload.error || null
            : null;

        // Identity comes from the authenticated admin token (set by the route's
        // auth middleware). May be absent for unauthenticated/failed attempts.
        const admin = req.user || {};

        // Prefer body captured post-parse (covers multipart); fall back to early.
        const bodyForLog =
          req.body && Object.keys(req.body).length ? sanitizeData(req.body) : earlyBody;

        recordAudit({
          adminId: admin.id || admin._id || null,
          adminUsername: admin.username || (action === "LOGIN" ? req.body?.username : undefined) || "unknown",
          adminRole: admin.role || "admin",
          action,
          module,
          resource,
          resourceId,
          description: buildDescription({ action, module, resourceId, success }),
          // Do not store a body for pure deletes (nothing meaningful) or logins.
          newValues:
            method === "DELETE" || action === "LOGIN" || action === "LOGOUT"
              ? null
              : bodyForLog,
          method,
          endpoint: req.originalUrl ? req.originalUrl.split("?")[0] : pathAfterAdmin,
          ipAddress: getClientIp(req),
          userAgent: req.headers["user-agent"] || "",
          statusCode,
          success,
          errorMessage,
          metadata: {
            query: sanitizeData(req.query),
          },
        });
      } catch (err) {
        console.error("[auditLogger] finish handler error:", err?.message);
      }
    });

    return next();
  } catch (err) {
    // Auditing must never break the request.
    console.error("[auditLogger] middleware error:", err?.message);
    return next();
  }
}

export default auditLogger;
