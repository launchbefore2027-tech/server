// Package import
import express from "express";
import jwt from 'jsonwebtoken';

// Custom import
import Admin from "../../models/admin.js";
import User from "../../models/user.js";
import Redemption from "../../models/redemption.js";
import Order from "../../models/order.js";
import Ticket from "../../models/ticket.js";
import Transaction from "../../models/transaction.js";
import { buildDownlines, buildUplines } from '../../utils/buildReferralTree.js';
import { verifyPassword, hashPassword } from "../../utils/passwordHash.js";
import {
  isValidObjectId,
  pick,
  escapeRegex,
  parsePagination,
  parseSort,
  parseSearch,
  buildPaginationMeta,
  sendServerError,
  sanitizeUser,
  USER_PRIVATE_PROJECTION,
} from "../../utils/adminHelpers.js";
import { getDashboardSummary, getDashboardCharts } from "../../utils/dashboardStats.js";

const router = express.Router();

// Admin authorization middleware.
// The admin panel authenticates with an `Authorization: Bearer <jwt>` header only.
// (The previous implementation also read the `token` cookie but then split it on a
// space, so cookie auth never actually worked.) Header-only auth is kept on purpose:
// cookies are sent automatically by the browser (SameSite=None in production), so
// accepting them here would expose every admin mutation to CSRF.
export const isAdminLoggedIn = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = typeof authHeader === "string" && authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : null;

  if (!token) {
    return res.status(401).json({ success: false, message: "Access token is missing" });
  }

  jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] }, (err, user) => {
    if (err) {
      return res.status(403).json({ success: false, message: "Invalid token" });
    }

    if (!user || user.isAdmin !== true) {
      return res.status(403).json({ success: false, message: "Not authorized as admin" });
    }

    req.user = user;
    next();
  });
};

// Admin login route
router.post("/login", async (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
    return res.status(400).json({ success: false, message: "Username and password are required" });
  }

  try {
    const admin = await Admin.findOne({ username: username.trim() });
    const { valid, needsRehash } = admin
      ? await verifyPassword(password, admin.password)
      : { valid: false, needsRehash: false };

    // Same status + message for unknown user and wrong password, so the endpoint
    // cannot be used to enumerate admin usernames.
    if (!admin || !valid) {
      return res.status(401).json({ success: false, message: "Invalid username or password" });
    }

    // Opt-in upgrade of legacy plaintext admin passwords to scrypt hashes. Gated by
    // an env flag because operators may still read plaintext passwords with
    // scripts/utilities/get-admin.js; once enabled, that script shows a hash.
    if (needsRehash && process.env.ADMIN_PASSWORD_AUTO_HASH === "true") {
      try {
        await Admin.updateOne({ _id: admin._id }, { $set: { password: await hashPassword(password) } });
      } catch (rehashErr) {
        console.error("[admin] password rehash failed:", rehashErr);
      }
    }

    // Generate JWT token.
    // NOTE: `id` and `role` are additive claims used for audit attribution. They
    // do not change existing behaviour (existing consumers only read `username`
    // and `isAdmin`); older tokens without them still work everywhere.
    const token = jwt.sign(
      { id: admin._id, username: admin.username, role: admin.role || "admin", isAdmin: true },
      process.env.JWT_SECRET,
      { expiresIn: "2d", algorithm: "HS256" }
    );

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // HTTPS in prod
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', // Or 'strict' or 'none' if cross-site (see below)
      maxAge: 24 * 60 * 60 * 1000, // 1 day // need to be discussed
      path: '/',
      ...(process.env.NODE_ENV === 'production' ? {} : { domain: 'localhost' })
    });
    res.status(200).json({ success: true, message: "Login SuccessFull", data: { token, username: admin.username } });
  } catch (error) {
    sendServerError(res, error, "Server error", "login");
  }
});

// Admin logout — clears the auth cookie. The audit middleware records this as a
// LOGOUT activity automatically (it is a mutating, authenticated admin request).
router.post("/logout", isAdminLoggedIn, async (req, res) => {
  try {
    res.clearCookie("token", { path: "/" });
    res.status(200).json({ success: true, message: "Logged out successfully" });
  } catch (error) {
    sendServerError(res, error, "Server error", "logout");
  }
});

const formatAddress = (address) =>
  address && typeof address === "object" && !Array.isArray(address)
    ? Object.values(address).filter(Boolean).join(", ")
    : (address || "");

const USER_SORT_FIELDS = ["user_name", "user_id", "email_id", "mobile_number", "amount_wallet", "gold_wallet", "silver_wallet", "verified", "createdAt", "_id"];

// Get Admin users.
// Without `page` the full list is returned (original contract). With `page` the
// list is paginated, searchable, filterable and sorted on the server:
//   ?page=1&limit=10&search=&verified=true|false&sortBy=user_name&sortDir=asc
// Sensitive fields (OTP, KYC document paths, cart) are never returned.
router.get("/", isAdminLoggedIn, async (req, res) => {
  try {
    const filter = {};
    const search = parseSearch(req.query.search);
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ user_name: rx }, { user_id: rx }, { email_id: rx }, { mobile_number: rx }];
    }
    if (req.query.verified === "true") filter.verified = true;
    else if (req.query.verified === "false") filter.verified = { $ne: true };

    const paginate = req.query.page !== undefined;
    const sort = parseSort(req.query, USER_SORT_FIELDS, "_id");
    let query = User.find(filter).select(USER_PRIVATE_PROJECTION).sort(sort).lean();

    let pagination;
    if (paginate) {
      const p = parsePagination(req.query);
      query = query.skip(p.skip).limit(p.limit);
      const total = await User.countDocuments(filter);
      pagination = buildPaginationMeta(p, total);
    }

    const users = await query;
    const data = users.map((user) => ({ ...user, formatted_address: formatAddress(user.address) }));
    res.status(200).json({ success: true, message: "Users Fetched Successfully", data, ...(pagination ? { pagination } : {}) });
  } catch (error) {
    sendServerError(res, error, "Error retrieving users", "list users");
  }
});

// Protected route for admin dashboard (KPI summary). Declared before "/:userId"
// routes so it can never be shadowed by them.
router.get("/dashboard", isAdminLoggedIn, async (req, res) => {
  try {
    const data = await getDashboardSummary();
    res.status(200).json({ success: true, message: "fetch Admin dashboard data", data });
  } catch (error) {
    sendServerError(res, error, "Failed to load dashboard data", "dashboard");
  }
});

// Real-data time series / breakdowns for the dashboard charts.
// ?days=7|30|90|180|365 (default 30)
router.get("/dashboard/charts", isAdminLoggedIn, async (req, res) => {
  try {
    const data = await getDashboardCharts({ days: req.query.days });
    res.status(200).json({ success: true, message: "Dashboard charts fetched", data });
  } catch (error) {
    sendServerError(res, error, "Failed to load dashboard charts", "dashboard charts");
  }
});

const EDITABLE_USER_FIELDS = ["user_name", "email_id", "mobile_number", "alternate_mobile_number", "address", "amount_wallet", "silver_wallet", "gold_wallet"];
const ADDRESS_KEYS = ["street", "area", "city", "state", "county"];

// Edit Admin user details
router.put("/:userId", isAdminLoggedIn, async (req, res) => {
  const { userId } = req.params;
  if (!isValidObjectId(userId)) {
    return res.status(400).json({ success: false, message: "Invalid user id" });
  }

  const updates = pick(req.body, EDITABLE_USER_FIELDS);

  for (const field of ["user_name", "email_id", "mobile_number", "alternate_mobile_number"]) {
    if (updates[field] !== undefined && typeof updates[field] !== "string") {
      return res.status(400).json({ success: false, message: `${field} must be a string` });
    }
  }
  for (const field of ["amount_wallet", "silver_wallet", "gold_wallet"]) {
    if (updates[field] === undefined || updates[field] === "" || updates[field] === null) {
      delete updates[field];
      continue;
    }
    const value = Number(updates[field]);
    if (!Number.isFinite(value) || value < 0) {
      return res.status(400).json({ success: false, message: `${field} must be a non-negative number` });
    }
    updates[field] = value;
  }
  // The address is a structured object; a pre-formatted display string (as the
  // panel used to send back) must not overwrite it.
  if (updates.address !== undefined) {
    if (updates.address && typeof updates.address === "object" && !Array.isArray(updates.address)) {
      updates.address = pick(updates.address, ADDRESS_KEYS);
    } else {
      delete updates.address;
    }
  }

  try {
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Empty strings keep the existing value (original behaviour).
    user.user_name = updates.user_name || user.user_name;
    user.email_id = updates.email_id || user.email_id;
    user.mobile_number = updates.mobile_number || user.mobile_number;
    user.alternate_mobile_number = updates.alternate_mobile_number || user.alternate_mobile_number;
    if (updates.address) {
      for (const [key, value] of Object.entries(updates.address)) user.set(`address.${key}`, value);
    }
    if (updates.amount_wallet !== undefined) user.amount_wallet = updates.amount_wallet;
    if (updates.silver_wallet !== undefined) user.silver_wallet = updates.silver_wallet;
    if (updates.gold_wallet !== undefined) user.gold_wallet = updates.gold_wallet;
    user.updated_by = req.user?.username || user.updated_by;

    await user.save();
    const data = sanitizeUser(user);
    data.formatted_address = formatAddress(data.address);
    res.status(200).json({ success: true, message: "User updated successfully", data });
  } catch (error) {
    sendServerError(res, error, "Error updating user", "update user");
  }
});

// Delete a user
router.delete("/:userId", isAdminLoggedIn, async (req, res) => {
  const { userId } = req.params;
  if (!isValidObjectId(userId)) {
    return res.status(400).json({ success: false, message: "Invalid user id" });
  }

  try {
    const user = await User.findById(userId, "user_id").lean();
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // Hard-deleting a user who still owns claims, orders, tickets or transactions
    // orphans those records (claims then show "User not found" in the panel and
    // can no longer be attributed). Refuse instead of silently breaking them.
    const [claims, orders, tickets, transactions] = await Promise.all([
      Redemption.countDocuments({ user_id: String(user._id) }),
      Order.countDocuments({ userId: user._id }),
      user.user_id ? Ticket.countDocuments({ user: user.user_id }) : 0,
      user.user_id ? Transaction.countDocuments({ user_id: user.user_id }) : 0,
    ]);
    if (claims || orders || tickets || transactions) {
      return res.status(409).json({
        success: false,
        message: "This user has claims, orders, tickets or transactions and cannot be deleted.",
        data: { claims, orders, tickets, transactions },
      });
    }

    await User.deleteOne({ _id: userId });
    res.status(200).json({ success: true, message: "User deleted successfully" });
  } catch (error) {
    sendServerError(res, error, "Error deleting user", "delete user");
  }
});

// Admin route to get full referral tree from a root user
router.get("/referral-tree/:userId", isAdminLoggedIn, async (req, res) => {
  if (!isValidObjectId(req.params.userId)) {
    return res.status(400).json({ success: false, message: "Invalid user id" });
  }
  try {
    const user = await User.findById(req.params.userId).select("user_name email_id amount_wallet");
    if (!user) return res.status(404).json({ message: "User not found" });

    const downlines = await buildDownlines(user._id);
    const uplines = await buildUplines(user._id);

    res.json({
      root: {
        _id: user._id,
        username: user.user_name,
        email: user.email_id,
        amount_wallet: user.amount_wallet,
        referrals: downlines,
        referrer: uplines,
      }
    });
  } catch (err) {
    sendServerError(res, err, "Failed to fetch referral tree", "referral tree");
  }
});


export { router as adminUserRoute };
