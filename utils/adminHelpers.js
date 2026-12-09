// Shared helpers for admin routes: input validation, field whitelisting,
// pagination parsing and safe error responses. Kept dependency-free so they can
// be unit tested in isolation.

import mongoose from "mongoose";

// True only for a real 24-hex ObjectId string (mongoose's isValid also accepts any
// 12-char string, which would let garbage reach findById and throw a CastError).
export const isValidObjectId = (value) =>
    typeof value === "string" && /^[a-f\d]{24}$/i.test(value) && mongoose.Types.ObjectId.isValid(value);

// Copy only whitelisted keys that are actually present in `source` (prevents mass
// assignment of fields such as tickets, winning_codes, wallets, etc.).
export const pick = (source, keys) => {
    const out = {};
    if (!source || typeof source !== "object") return out;
    for (const key of keys) {
        if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
            out[key] = source[key];
        }
    }
    return out;
};

// Escape user input before using it inside a RegExp (no ReDoS / regex injection).
export const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const MAX_PAGE_SIZE = 100;

// Parse ?page=&limit= into safe numbers. Limit is hard-capped.
export const parsePagination = (query = {}, { defaultLimit = 10, maxLimit = MAX_PAGE_SIZE } = {}) => {
    let page = parseInt(query.page, 10);
    let limit = parseInt(query.limit, 10);
    if (!Number.isFinite(page) || page < 1) page = 1;
    if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
    if (limit > maxLimit) limit = maxLimit;
    return { page, limit, skip: (page - 1) * limit };
};

// Build a whitelisted sort object. Unknown fields fall back to the default.
export const parseSort = (query = {}, allowed = [], fallback = "_id") => {
    const field = allowed.includes(query.sortBy) ? query.sortBy : fallback;
    const dir = query.sortDir === "asc" ? 1 : -1;
    const sort = { [field]: dir };
    // Stable tie-breaker so pages never overlap or skip records.
    if (field !== "_id") sort._id = dir;
    return sort;
};

// Trimmed, length-limited search term or "" when absent/invalid.
export const parseSearch = (value, maxLen = 100) =>
    typeof value === "string" ? value.trim().slice(0, maxLen) : "";

export const buildPaginationMeta = ({ page, limit }, total) => {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return { page, limit, total, totalPages, hasMore: page < totalPages };
};

// Log the real error server-side and send a generic message to the client, so
// stack traces / schema internals never leak through API responses.
export const sendServerError = (res, err, message = "Internal server error", context = "") => {
    console.error(`[admin]${context ? ` ${context}` : ""}`, err);
    if (res.headersSent) return;
    // Mongoose validation failures are client errors and safe to surface.
    if (err && err.name === "ValidationError") {
        return res.status(400).json({ success: false, message: err.message });
    }
    if (err && err.code === 11000) {
        return res.status(409).json({ success: false, message: "A record with the same unique value already exists" });
    }
    return res.status(500).json({ success: false, message });
};

// Fields that must never leave the server in an admin user payload. KYC document
// paths (Aadhaar/PAN) are intentionally excluded too — the admin panel no longer
// displays them, so there is no reason to ship them to the browser.
export const USER_PRIVATE_FIELDS = ["otp", "otp_expiry", "aadhar_card", "pan_card", "cart", "__v"];
export const USER_PRIVATE_PROJECTION = USER_PRIVATE_FIELDS.map((f) => `-${f}`).join(" ");

export const sanitizeUser = (user) => {
    if (!user) return user;
    const plain = typeof user.toJSON === "function" ? user.toJSON() : { ...user };
    for (const field of USER_PRIVATE_FIELDS) delete plain[field];
    return plain;
};

// Run `fn(session)` inside a MongoDB transaction when the deployment supports it
// (replica set / Atlas). On a standalone server transactions are unavailable, so
// fall back to running `fn(null)` without one — callers must keep their writes
// ordered so a partial failure leaves data consistent.
export const withOptionalTransaction = async (fn) => {
    let session;
    try {
        session = await mongoose.startSession();
    } catch {
        return fn(null);
    }
    try {
        let result;
        await session.withTransaction(async () => {
            result = await fn(session);
        });
        return result;
    } catch (err) {
        const unsupported =
            err?.code === 20 || // IllegalOperation: transactions need a replica set
            /Transaction numbers are only allowed|replica set/i.test(err?.message || "");
        if (unsupported) return fn(null);
        throw err;
    } finally {
        await session.endSession().catch(() => {});
    }
};
