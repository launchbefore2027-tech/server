// Package Imports
import express from "express";

// Custom imports
import { payinWebhook, payoutWebhook } from "../controllers/paymentController.js";

const router = express.Router();

// Gateway callbacks — intentionally NOT behind authenticateToken. The MD5
// signature on the payload (verified inside the controller with the merchant
// API token) is the authentication mechanism.
router.post("/webhook/payin", payinWebhook);
router.post("/webhook/payout", payoutWebhook);

export { router as paymentWebhookRoute };
