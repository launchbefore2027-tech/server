import jwt from 'jsonwebtoken';
import dotenv from "dotenv";


dotenv.config();
export const logServerStart = (message, domain, port) => {
  console.log(`${message} ${domain}:${port}`);
};

export const logDBConnect = (message, error = null) => {
  console.log(error ? `${message}: ${error}` : `${message}`);
};

export const validatePhoneNumber = (phone) => {
  // Remove all non-numeric characters for validation
  const cleanPhone = phone.replace(/\D/g, "");
  // Allow 10 digits or 12 digits starting with 91
  return cleanPhone.length === 10 || 
         (cleanPhone.length === 12 && cleanPhone.startsWith("91"));
};

export const validateEmail = (email) => /^[\w.-]+@([\w-]+\.)+[\w-]{2,}$/.test(email);
export const validateNonEmptyString = (str) => typeof str === "string" && str.trim().length > 0;
export const validateObject = (obj) => typeof obj === "object" && obj !== null && !Array.isArray(obj);

export const authenticateToken = (req, res, next) => {
  // The Authorization header is the session the app is actually using, so it wins.
  // A leftover `token` cookie from a previous login (cookies outlive a client-side
  // logout) used to take precedence and authenticate requests as that OLD account,
  // making every own-data request fail authorizeSelf with 403.
  const token = req.headers['authorization']?.split(' ')[1] || req.cookies?.token;

  if (!token) {
    return res.status(401).json({ success: false, message: "Access token is missing" });
  }

  // 403 (not 401) for a bad/expired token is kept on purpose: the user app's
  // axios interceptor treats 403 as "session expired" and sends the user to login.
  jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] }, (err, user) => {
    if (err) {
      return res.status(403).json({ success: false, message: "Invalid or expired token" });
    }

    req.user = user; // Add user info to request
    next();
  });
};

// Authorization guard that enforces a user can only act on their OWN records.
// `getResourceUserId(req)` returns the user id the request is targeting (from a
// route param or body field). It is compared against the authenticated user's id
// (req.user.id from the JWT). This does not change behaviour for legitimate users
// (who always operate on their own id) — it only blocks IDOR / cross-user access.
export const authorizeSelf = (getResourceUserId) => (req, res, next) => {
  const authUserId = req.user && req.user.id;
  const resourceUserId = getResourceUserId(req);

  if (!authUserId) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  if (!resourceUserId || String(resourceUserId) !== String(authUserId)) {
    return res
      .status(403)
      .json({ success: false, message: "Forbidden: you can only access your own data" });
  }

  next();
};
