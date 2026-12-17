// Security middleware: rate limiters and helmet configuration.
// These are additive protections and do NOT change any business logic or
// response shape for legitimate traffic. They only throttle abusive volumes
// and add standard HTTP security headers.

import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';

// Standard JSON error shape used across the API, so rate-limit responses look
// the same as the rest of the app's responses.
const limitHandler = (message) => (req, res /*, next, options */) => {
  res.status(429).json({ success: false, message });
};

// General limiter for the whole API surface. Generous, so normal usage is never
// affected; only protects against flooding / scraping / DoS-through-volume.
export const generalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // per IP per window
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: limitHandler('Too many requests. Please try again later.'),
});

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Keys a limiter by the email/mobile in the request body so one account can't be
// spammed or brute-forced from many IPs. Falls back to the client IP when absent.
const identifierKey = (prefix) => (req) => {
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
  return identifier ? `${prefix}:${identifier}` : `${prefix}:ip:${ipKeyGenerator(req.ip)}`;
};

const limiter = ({ windowMs = FIFTEEN_MINUTES, limit, message, keyGenerator }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: limitHandler(message),
    ...(keyGenerator ? { keyGenerator } : {}),
  });

// Per-IP limits are sized for shared networks (mobile carrier NAT, offices, campuses)
// where many legitimate users share one address. The per-identifier limits below are
// what actually stop OTP spam and brute force against a single account.

// POST /user/login — sends a code, so it costs money and can spam an inbox.
export const loginIpLimiter = limiter({
  limit: 40,
  message: 'Too many sign-in attempts from this network. Please try again in a few minutes.',
});

// POST /user/resend-otp — the route itself also enforces a 90s cooldown per user.
export const resendOtpIpLimiter = limiter({
  limit: 30,
  message: 'Too many OTP requests. Please wait before requesting another code.',
});

// Codes sent to one email/mobile (login + resend combined). The 90s per-user cooldown
// already caps this near 10 per 15 minutes; this is the backstop if that check is bypassed.
export const otpSendIdentifierLimiter = limiter({
  limit: 10,
  keyGenerator: identifierKey('otp-send'),
  message: 'Too many codes requested for this account. Please wait a few minutes and try again.',
});

// POST /user/verify-otp — generous per IP, strict per account (6-digit codes).
export const verifyOtpIpLimiter = limiter({
  limit: 60,
  message: 'Too many verification attempts. Please try again in a few minutes.',
});

export const verifyOtpIdentifierLimiter = limiter({
  limit: 10,
  keyGenerator: identifierKey('otp-verify'),
  message: 'Too many incorrect codes. Please request a new code in a few minutes.',
});

// POST /user/register
export const registerLimiter = limiter({
  limit: 20,
  message: 'Too many sign-up attempts. Please try again in a few minutes.',
});

// Admin panel login (unchanged: 30 per IP per 15 minutes).
export const adminAuthLimiter = limiter({
  limit: 30,
  message: 'Too many attempts. Please try again in a few minutes.',
});

// Limiter for the Activity Log read APIs. Audit queries can be relatively heavy
// (filtering/sorting over a large collection), so cap how fast an admin client
// can hammer them. Generous enough for normal dashboard use (polling, paging).
export const auditLogsLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  limit: 300, // per IP per window
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: limitHandler('Too many activity-log requests. Please slow down.'),
});

// POST /payments/deposit — each call creates a real gateway order upstream, so
// cap it tighter than the general API limiter. Normal use is a few per session.
export const paymentCreateLimiter = limiter({
  limit: 30,
  message: 'Too many deposit attempts. Please wait a few minutes and try again.',
});

// Helmet configured to add security headers WITHOUT breaking the app:
// - CSP is disabled because this server also serves images/uploads consumed
//   cross-origin by the SPA; a strict default CSP would block them.
// - Cross-Origin-Resource-Policy is set to cross-origin so the SPA (different
//   origin) can still load /uploads images.
export const helmetConfig = helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
});

// Destructive bulk operations (e.g. deleting all of a tournament's tickets).
// Legitimate use is a handful of times per session; this stops scripted abuse
// with a stolen token and accidental double submissions from hammering the DB.
export const bulkDeleteLimiter = limiter({
  limit: 20,
  message: 'Too many bulk delete requests. Please wait a few minutes and try again.',
});
