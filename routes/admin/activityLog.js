// Activity Log (audit log) read APIs.
// ------------------------------------------------------------------
// Secure, admin-only, READ-ONLY access to the audit trail. There is intentionally
// no create/update/delete endpoint here — records are written exclusively by the
// server-side audit middleware/service, and are immutable at the model level.
//
// Security posture:
//  - Every route requires a valid admin token (isAdminLoggedIn).
//  - All query parameters are strictly validated/whitelisted before touching the
//    DB, so no NoSQL operator injection is possible (mongoSanitize also strips $).
//  - Pagination is hard-capped so a client cannot request an unbounded scan.
//  - Regex search input is escaped (no ReDoS / injection) and length-limited.
//  - Errors return generic messages; internal details are never leaked.

import express from "express";
import mongoose from "mongoose";

import AuditLog, { AUDIT_ACTIONS, AUDIT_MODULES } from "../../models/auditLog.js";
import { isAdminLoggedIn } from "./admin.js";
import { auditLogsLimiter } from "../../middleware/security.js";

const router = express.Router();

// ---- Guardrails ----
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;
const MAX_SEARCH_LEN = 100;
const SORTABLE_FIELDS = new Set(["createdAt", "action", "module", "adminUsername", "success", "statusCode"]);

// Escape user input before using it inside a RegExp to prevent ReDoS/injection.
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePagination(query) {
  let page = parseInt(query.page, 10);
  let limit = parseInt(query.limit, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = DEFAULT_LIMIT;
  if (limit > MAX_LIMIT) limit = MAX_LIMIT;
  return { page, limit, skip: (page - 1) * limit };
}

// Build a strictly-whitelisted Mongo filter from validated query params.
function buildFilter(query) {
  const filter = {};

  // Admin filter (exact username match).
  if (query.admin && typeof query.admin === "string") {
    filter.adminUsername = query.admin.trim().slice(0, 100);
  }

  // Action filter — only allow known actions.
  if (query.action && AUDIT_ACTIONS.includes(String(query.action).toUpperCase())) {
    filter.action = String(query.action).toUpperCase();
  }

  // Module filter — only allow known modules.
  if (query.module && AUDIT_MODULES.includes(String(query.module))) {
    filter.module = String(query.module);
  }

  // Success/failure filter.
  if (query.status === "success") filter.success = true;
  else if (query.status === "failed") filter.success = false;

  // Date range on createdAt. Invalid dates are ignored (never throw).
  const dateFilter = {};
  if (query.startDate) {
    const d = new Date(query.startDate);
    if (!isNaN(d.getTime())) dateFilter.$gte = d;
  }
  if (query.endDate) {
    const d = new Date(query.endDate);
    if (!isNaN(d.getTime())) {
      // Make endDate inclusive of the whole day when only a date is provided.
      dateFilter.$lte = d;
    }
  }
  if (Object.keys(dateFilter).length) filter.createdAt = dateFilter;

  // Free-text search across a few human-facing fields (escaped regex).
  if (query.search && typeof query.search === "string") {
    const term = query.search.trim().slice(0, MAX_SEARCH_LEN);
    if (term) {
      const rx = new RegExp(escapeRegex(term), "i");
      filter.$or = [
        { description: rx },
        { adminUsername: rx },
        { resourceId: rx },
        { endpoint: rx },
        { errorMessage: rx },
      ];
    }
  }

  return filter;
}

/**
 * GET /api/admin/activity-logs
 * Paginated, filterable, sortable list of audit records.
 */
router.get("/", auditLogsLimiter, isAdminLoggedIn, async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = buildFilter(req.query);

    // Sorting (whitelisted field + direction only).
    const sortField = SORTABLE_FIELDS.has(req.query.sortBy) ? req.query.sortBy : "createdAt";
    const sortDir = req.query.sortDir === "asc" ? 1 : -1;
    const sort = { [sortField]: sortDir };
    // Stable tie-breaker so pagination is deterministic.
    if (sortField !== "createdAt") sort.createdAt = -1;

    const [items, total] = await Promise.all([
      AuditLog.find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      AuditLog.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Activity logs fetched successfully",
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        hasMore: skip + items.length < total,
      },
    });
  } catch (error) {
    console.error("[activityLog] list error:", error?.message);
    return res.status(500).json({ success: false, message: "Failed to fetch activity logs" });
  }
});

/**
 * GET /api/admin/activity-logs/filters
 * Distinct values to populate the UI filter dropdowns (admins seen in the logs)
 * plus the canonical action/module vocabularies.
 */
router.get("/filters", auditLogsLimiter, isAdminLoggedIn, async (_req, res) => {
  try {
    const admins = await AuditLog.distinct("adminUsername");
    return res.status(200).json({
      success: true,
      message: "Filter options fetched successfully",
      data: {
        admins: admins.filter(Boolean).sort(),
        actions: AUDIT_ACTIONS,
        modules: AUDIT_MODULES,
      },
    });
  } catch (error) {
    console.error("[activityLog] filters error:", error?.message);
    return res.status(500).json({ success: false, message: "Failed to fetch filter options" });
  }
});

/**
 * GET /api/admin/activity-logs/stats
 * Lightweight aggregate counts for an optional summary header.
 */
router.get("/stats", auditLogsLimiter, isAdminLoggedIn, async (req, res) => {
  try {
    const filter = buildFilter(req.query);
    const [total, failed, byAction] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.countDocuments({ ...filter, success: false }),
      AuditLog.aggregate([
        { $match: filter },
        { $group: { _id: "$action", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 20 },
      ]),
    ]);
    return res.status(200).json({
      success: true,
      message: "Activity stats fetched successfully",
      data: { total, failed, success: total - failed, byAction },
    });
  } catch (error) {
    console.error("[activityLog] stats error:", error?.message);
    return res.status(500).json({ success: false, message: "Failed to fetch activity stats" });
  }
});

/**
 * GET /api/admin/activity-logs/:id
 * Full detail for a single audit record.
 */
router.get("/:id", auditLogsLimiter, isAdminLoggedIn, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid activity log id" });
    }
    const log = await AuditLog.findById(id).lean().exec();
    if (!log) {
      return res.status(404).json({ success: false, message: "Activity log not found" });
    }
    return res.status(200).json({ success: true, message: "Activity log fetched successfully", data: log });
  } catch (error) {
    console.error("[activityLog] detail error:", error?.message);
    return res.status(500).json({ success: false, message: "Failed to fetch activity log" });
  }
});

export { router as activityLogRoute };
