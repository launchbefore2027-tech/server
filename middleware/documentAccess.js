// Authorization guard for KYC documents (Aadhaar / PAN) stored under
// uploads/documents. These contain government-ID PII and must never be publicly
// downloadable. Access is allowed only to:
//   - an authenticated admin (JWT with isAdmin), or
//   - the owning user (the file is referenced by their own aadhar_card/pan_card).
//
// The token is read from the httpOnly cookie (so same-site <img>/window.open work)
// OR the Authorization header (so authenticated blob fetches work). No token is
// ever expected in the URL.

import jwt from "jsonwebtoken";
import path from "path";
import User from "../models/user.js";

const extractToken = (req) => {
  if (req.cookies && req.cookies.token) return req.cookies.token;
  const authHeader = req.headers["authorization"];
  if (authHeader && authHeader.startsWith("Bearer ")) return authHeader.split(" ")[1];
  return null;
};

export const authorizeDocumentAccess = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(403).json({ success: false, message: "Invalid or expired token" });
    }

    // Admins may view any KYC document (needed for verification workflows).
    if (decoded.isAdmin) {
      return next();
    }

    // Otherwise, the caller may only access a file referenced by their own record.
    if (!decoded.id) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    // req.path here is relative to the mount point, e.g. "/aadhar_card-123.jpg".
    const requestedFile = path.basename(decodeURIComponent(req.path));

    const user = await User.findById(decoded.id).select("aadhar_card pan_card");
    if (!user) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const ownsFile = [user.aadhar_card, user.pan_card]
      .filter(Boolean)
      .some((stored) => path.basename(stored) === requestedFile);

    if (!ownsFile) {
      return res.status(403).json({ success: false, message: "Forbidden: not your document" });
    }

    return next();
  } catch (error) {
    console.error("[documentAccess] error:", error);
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};
