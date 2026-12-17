// Package Imports
import express from "express";
import dotenv from "dotenv";
import bodyParser from "body-parser";
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from "path";
import mongoSanitize from "express-mongo-sanitize";
import {
  generalApiLimiter,
  loginIpLimiter,
  resendOtpIpLimiter,
  otpSendIdentifierLimiter,
  verifyOtpIpLimiter,
  verifyOtpIdentifierLimiter,
  registerLimiter,
  adminAuthLimiter,
  paymentCreateLimiter,
  helmetConfig,
} from "./middleware/security.js";
import { authorizeDocumentAccess } from "./middleware/documentAccess.js";

// SECURITY FINDING: PHASE 3 AUDIT (May 30, 2026)
// 1. CRITICAL: Complete absence of request rate limiting or brute force throttling (DDoS vulnerability).
//    - Solution: Integrate express-rate-limit middleware on critical endpoints.
// 2. HIGH: Missing HTTP Security Headers (no helmet configured).
//    - Solution: Integrate helmet middleware globally to prevent clickjacking/frame injection.
// 3. MEDIUM: Lack of explicit API Versioning (/api/v1 prefix) on routes.
// 4. MEDIUM: Loose try/catch response blocks leaking raw schema exception logs (info disclosure).
// Custom Imports
import { appMetaDataRoute } from "./routes/admin/appMetaData.js";
import { connectDB } from "./config/db.js";
import { SERVER_STARTS_MESSAGE } from "./constants/index.js";
import { logServerStart } from "./utils/usersUtils.js";
import { adminUserRoute } from "./routes/admin/admin.js"
import { tournamentRoute } from "./routes/admin/tournament.js";
import { productRoute } from "./routes/admin/product.js";
import { ticketRoute } from "./routes/admin/ticket.js";
import { gameRoute } from "./routes/admin/game.js";
import { transactionsRoute } from "./routes/admin/transactions.js";
import { adminRedemptionRoute } from "./routes/admin/redemption.js";
import { adminReferralEarningsRoute } from "./routes/admin/referralEarnings.js";
import { adminOrderRoute } from "./routes/admin/order.js";
import { adminContactRoute } from "./routes/admin/contact.js";
import { faqRoute } from "./routes/admin/faq.js";
import { qrCodeRoute } from "./routes/admin/qrCode.js";
import { activityLogRoute } from "./routes/admin/activityLog.js";
import { auditLogger } from "./middleware/auditLogger.js";

// User Routes
import { userGameRoute } from "./routes/user/game.js";
import { authRoute } from "./routes/user/auth.js";
import { userTournamentRoute } from "./routes/user/tournament.js";
import { userTicketRoute } from "./routes/user/ticket.js";
import { redemptionRoute } from "./routes/redemptionRoutes.js";
import { userAppMetaDataRoute } from "./routes/user/appMetaData.js";
import { referralEarningsRoute } from "./routes/user/referralEarnings.js";
import { userCartRoute } from "./routes/user/cart.js";
import { userOrderRoute } from "./routes/user/order.js";
import { contactRoute } from "./routes/user/contact.js";
import { userFaqRoute } from "./routes/user/faq.js";
import { userQRCodeRoute } from "./routes/user/qrCode.js";
import { userPaymentsRoute } from "./routes/user/payments.js";
import { paymentWebhookRoute } from "./routes/paymentWebhooks.js";

// Debug Routes
import msg91DebugRoute from "./routes/debug/msg91Debug.js";
import Ticket from "./models/ticket.js";

import { fileURLToPath } from "url";

// Recreate __dirname in ES Module scope
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize dotenv for environment variables
dotenv.config();

// Set up your express app
const app = express();

// Trust the first proxy hop (Netlify/Nginx/etc.) so client IPs are read
// correctly for rate limiting and secure cookies in production.
app.set("trust proxy", 1);

// Security HTTP headers (X-Content-Type-Options, X-Frame-Options via frameguard,
// HSTS in production, etc.). Configured in ./middleware/security.js so it does
// not block cross-origin image/upload loading used by the SPA.
app.use(helmetConfig);

// SECURITY AUDIT: CORS is properly configured to whitelist specific development and production domains.
// Recommendation: Ensure wildcard fallback isn't added dynamically in prod setups.
const allowedOrigins = process.env.NODE_ENV === 'production'
  ? [process.env.APP_URL, process.env.ADMIN_URL].filter(Boolean)
  : [process.env.APP_URL, process.env.ADMIN_URL, "http://localhost:5173", "http://localhost:5174", "http://localhost:5175", "http://localhost:5176", "http://localhost:5177", "https://lucky-scratch-main-dev.kcslabs.in", "https://lucky-scratch-admin-dev.kcslabs.in"].filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
  // Let browsers cache preflight results for 10 minutes. The admin panel is
  // cross-origin and sends an Authorization header, so without this every API
  // call was preceded by its own OPTIONS round-trip.
  maxAge: 600,
}));

app.use(cookieParser()); // Parse cookies
const PORT = process.env.PORT || 5000;

// Middleware
// SECURITY AUDIT: CRITICAL MISSING MIDDLEWARE
// 1. Missing helmet() to protect from clickjacking (X-Frame-Options), mime sniffing (X-Content-Type-Options) and CSP.
// 2. Missing express-rate-limit to protect against brute-force/DDoS attacks on endpoints (e.g. login, send OTP).
app.use(express.json({ limit: "1mb" })); // Parse JSON body (with size limit to prevent oversized-payload DoS)
app.use(bodyParser.urlencoded({ extended: true, limit: "1mb" }));

// Neutralize NoSQL operator injection ($gt, $where, etc.) in body/query/params.
app.use(mongoSanitize());

// Baseline rate limiting across the whole API surface (generous; only blocks flooding).
app.use("/api", generalApiLimiter);

// Liveness probe for hosting platforms (Render health checks, uptime monitors).
app.get("/api/health", (req, res) => res.json({ success: true, status: "ok" }));

// Stricter limits on authentication + OTP endpoints to stop brute force / OTP abuse.
// Each endpoint has its own budget (previously login/register/verify shared one).
app.use("/api/user/login", loginIpLimiter);
app.use("/api/user/resend-otp", resendOtpIpLimiter);
app.use(["/api/user/login", "/api/user/resend-otp"], otpSendIdentifierLimiter);
app.use("/api/user/verify-otp", verifyOtpIpLimiter, verifyOtpIdentifierLimiter);
app.use("/api/user/register", registerLimiter);
app.use("/api/admin/user/login", adminAuthLimiter);
app.use("/api/payments/deposit", paymentCreateLimiter);

// User Routes
app.use("/api/user", authRoute);
app.use("/api/game", userGameRoute);
app.use("/api/tournament", userTournamentRoute);
app.use("/api/ticket", userTicketRoute);
app.use('/api/redemptions', redemptionRoute);
app.use('/api/appMetaData', userAppMetaDataRoute);
app.use('/api/referral-earnings', referralEarningsRoute);
app.use('/api/cart', userCartRoute);
app.use('/api/orders', userOrderRoute);
app.use('/api/contact', contactRoute);
app.use('/api/faq', userFaqRoute);
app.use('/api/qr-codes', userQRCodeRoute);

// Payment gateway: webhook callbacks first (signature-authenticated, no JWT),
// then the authenticated user deposit routes.
app.use('/api/payments', paymentWebhookRoute);
app.use('/api/payments', userPaymentsRoute);

// Admin Routes
// Audit auto-capture: mounted FIRST on the whole admin surface so it can observe
// every mutating admin request and record the real server-side outcome. It calls
// next() immediately and writes asynchronously, so it never changes behaviour.
app.use("/api/admin", auditLogger);

// Activity Log (audit) read APIs — admin-only, read-only. Mounted before the
// generic appMetaDataRoute (which also lives at /api/admin) so its dedicated
// paths resolve first.
app.use("/api/admin/activity-logs", activityLogRoute);

app.use("/api/admin", appMetaDataRoute);
app.use("/api/admin/user", adminUserRoute);
app.use("/api/admin/game", gameRoute);
app.use("/api/admin/tournament", tournamentRoute);
app.use("/api/admin/product", productRoute);
app.use("/api/admin/ticket", ticketRoute);
app.use("/api/admin/transactions", transactionsRoute);
app.use("/api/admin/redemptions", adminRedemptionRoute);
app.use("/api/admin/referral-earnings", adminReferralEarningsRoute);
app.use("/api/admin/orders", adminOrderRoute);
app.use("/api/admin/contact", adminContactRoute);
app.use("/api/admin/faq", faqRoute);
app.use("/api/admin/qr-codes", qrCodeRoute);

// Debug Routes — only mounted when explicitly enabled (never in production),
// since they expose partial credentials and outbound IP information.
if (process.env.ENABLE_DEBUG_ROUTES === "true") {
  app.use("/debug", msg91DebugRoute);
}

// Protect KYC documents (Aadhaar/PAN) BEFORE the public static mounts, so they
// are served only to the owning user or an admin. Everything else under /uploads
// (QR codes, product/app images) stays public.
app.use(
  ["/uploads/documents", "/api/uploads/documents"],
  authorizeDocumentAccess,
  express.static(path.join(__dirname, "uploads/documents"))
);

// Serve static files from "uploads" folder
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/api/uploads", express.static(path.join(__dirname, "uploads")));

// serve the React dist folder
app.use(express.static(path.join(__dirname, "dist")));

// for React Router (SPA) fallback - but NOT for /api or /uploads routes
// app.get("*", (req, res, next) => {
//   // Skip SPA fallback for API routes and uploads
//   if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
//     return next();
//   }

//   // Only serve index.html if dist folder exists
//   const indexPath = path.join(__dirname, "dist", "index.html");
//   if (require('fs').existsSync(indexPath)) {
//     res.sendFile(indexPath);
//   } else {
//     // If dist doesn't exist, send a helpful message
//     res.status(404).send('Admin panel not built. Run the admin panel in dev mode separately or build it first.');
//   }
// });

// Centralized error handler — prevents leaking stack traces / internal details
// to clients in production and gives multer/body-parser errors a consistent shape.
// (Placed after all routes; Express identifies it by its 4 arguments.)
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Multer file-upload errors carry a `code` and should be surfaced as 400s.
  const isClientError =
    err && (err.name === "MulterError" || err.status === 400 || err.statusCode === 400);
  const status = isClientError ? 400 : err?.status || err?.statusCode || 500;

  // Log full detail server-side only.
  console.error("[UnhandledError]", err);

  const isProd = process.env.NODE_ENV === "production";
  res.status(status).json({
    success: false,
    message: isClientError ? err.message : "Internal Server Error",
    // Only expose error details outside production to aid local debugging.
    ...(isProd ? {} : { error: err?.message }),
  });
});

// MongoDB connection
connectDB().then(async () => {
  try {
    await Ticket.syncIndexes();
  } catch (err) {
    console.error('Ticket index sync error:', err);
  }
  app.listen(PORT, () => {
    logServerStart(SERVER_STARTS_MESSAGE, "http://localhost", PORT);
  });
});
