// Package Imports
import express from "express";

// Custom imports
import {
    createDeposit,
    getDepositStatus,
    listMyDeposits,
} from "../../controllers/paymentController.js";
import { authenticateToken } from "../../utils/usersUtils.js";

const router = express.Router();

// All user payment routes require a valid user JWT.
router.use(authenticateToken);

// Start a gateway deposit — returns the cashierUrl the app should open.
router.post("/deposit", createDeposit);

// Poll deposit status (also self-heals if a webhook was missed).
router.get("/deposit/:merchantOrderNo/status", getDepositStatus);

// Caller's own gateway deposit history.
router.get("/deposits", listMyDeposits);

export { router as userPaymentsRoute };
