import mongoose from "mongoose";

/**
 * AuditLog / Activity Log
 * -----------------------
 * Immutable record of a meaningful admin-level action performed against the
 * server. Records are created ONLY from successful/attempted server-side
 * operations (see middleware/auditLogger.js + utils/auditLogger.js), never from
 * a raw frontend event. This collection is the source of truth for admin
 * activity.
 *
 * Security notes:
 *  - No mutation/delete APIs are exposed for this collection. It is append-only
 *    from the application's perspective.
 *  - Sensitive fields (passwords, tokens, OTPs, secrets, card/payment data) are
 *    stripped before anything is written here (see sanitizeData()).
 */

// Canonical action + module vocabularies. Kept permissive (String) so that new
// admin operations never fail to be recorded, but the common set is enumerated
// here for the UI filters and for consistency.
export const AUDIT_ACTIONS = [
  "LOGIN",
  "LOGOUT",
  "CREATE",
  "UPDATE",
  "DELETE",
  "STATUS_CHANGE",
  "APPROVE",
  "REJECT",
  "VERIFY",
  "ACTIVATE",
  "DEACTIVATE",
  "CONFIG_UPDATE",
  "OTHER",
];

export const AUDIT_MODULES = [
  "Auth",
  "Users",
  "Games",
  "Products",
  "Tournaments",
  "Tickets",
  "Orders",
  "Transactions",
  "Redemptions",
  "Referral Earnings",
  "Contact Messages",
  "FAQs",
  "QR Codes",
  "Settings",
  "Other",
];

const auditLogSchema = new mongoose.Schema(
  {
    // Who performed the action. adminId may be absent for legacy tokens or
    // unauthenticated attempts; adminUsername is the human-facing identifier.
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    adminUsername: { type: String, trim: true, default: "unknown", index: true },
    adminRole: { type: String, trim: true, default: "admin" },

    // What was done.
    action: { type: String, trim: true, default: "OTHER", index: true },
    module: { type: String, trim: true, default: "Other", index: true },

    // Which resource was affected.
    resource: { type: String, trim: true, default: "" },
    resourceId: { type: String, trim: true, default: null },

    // Human-readable summary, e.g. "Updated Products 64f...a1".
    description: { type: String, trim: true, default: "" },

    // Optional before/after snapshots (opt-in from controllers via the audit
    // service). The auto-capture middleware populates newValues from the request
    // body (sanitized) when appropriate.
    previousValues: { type: mongoose.Schema.Types.Mixed, default: null },
    newValues: { type: mongoose.Schema.Types.Mixed, default: null },

    // Request context.
    method: { type: String, trim: true, default: "" },
    endpoint: { type: String, trim: true, default: "" },
    ipAddress: { type: String, trim: true, default: "" },
    userAgent: { type: String, trim: true, default: "" },

    // Outcome.
    statusCode: { type: Number, default: null },
    success: { type: Boolean, default: true, index: true },
    errorMessage: { type: String, trim: true, default: null },

    // Free-form extra context (sanitized + size-capped).
    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  {
    timestamps: { createdAt: "createdAt", updatedAt: "updatedAt" },
    // Guard against accidental huge documents at the Mongo level is handled in
    // the sanitizer; keep minimize off so empty objects are still stored.
    minimize: false,
  }
);

// ----- Indexes tuned for the Activity Log queries -----
// Primary listing is always newest-first, so every filtered query benefits from
// a compound index ending in createdAt: -1.
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ adminUsername: 1, createdAt: -1 });
auditLogSchema.index({ module: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ success: 1, createdAt: -1 });
auditLogSchema.index({ resource: 1, resourceId: 1, createdAt: -1 });

// Optional retention: when AUDIT_LOG_TTL_DAYS is set to a positive integer, Mongo
// auto-expires records older than that many days. Left disabled by default so no
// audit data is ever silently lost unless retention is explicitly configured.
const ttlDays = parseInt(process.env.AUDIT_LOG_TTL_DAYS || "0", 10);
if (Number.isFinite(ttlDays) && ttlDays > 0) {
  auditLogSchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: ttlDays * 24 * 60 * 60 }
  );
}

// Append-only enforcement: block model-level updates/deletes so ordinary admin
// APIs (or a mistaken code path) cannot tamper with the audit trail. Genuine
// retention still works via the TTL index above, which operates below this layer.
const blockMutation = function (next) {
  next(new Error("Audit logs are immutable and cannot be modified or removed."));
};
["updateOne", "updateMany", "findOneAndUpdate", "deleteOne", "deleteMany", "findOneAndDelete"].forEach(
  (op) => auditLogSchema.pre(op, blockMutation)
);
auditLogSchema.pre("save", function (next) {
  if (!this.isNew) {
    return next(new Error("Audit logs are immutable and cannot be modified."));
  }
  next();
});

export default mongoose.model("AuditLog", auditLogSchema);
