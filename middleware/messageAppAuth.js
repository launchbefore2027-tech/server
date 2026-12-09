// Shared-secret guard for endpoints called by the Android message app.
// These endpoints create/verify UPI transactions and credit wallets, so they
// cannot be left open. The message app cannot present a user JWT, so it must
// send a static API key in the `x-api-key` header instead.
//
// Fails CLOSED: if MSG_APP_API_KEY is not configured, all requests are rejected.

import crypto from "crypto";

const timingSafeEqualStr = (a, b) => {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  // timingSafeEqual requires equal-length buffers; unequal length => not equal.
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

export const verifyMessageAppKey = (req, res, next) => {
  const configured = process.env.MSG_APP_API_KEY;

  if (!configured) {
    console.error("[messageAppAuth] MSG_APP_API_KEY is not set — rejecting request.");
    return res
      .status(503)
      .json({ success: false, message: "Service temporarily unavailable" });
  }

  const provided = req.headers["x-api-key"];
  if (!provided || !timingSafeEqualStr(provided, configured)) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  next();
};
