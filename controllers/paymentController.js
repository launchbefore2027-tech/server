// Package Imports
import crypto from "crypto";

// Custom Imports
import PaymentOrder from "../models/paymentOrder.js";
import Transaction from "../models/transaction.js";
import User from "../models/user.js";
import { creditDepositToWallet } from "../utils/depositCredit.js";
import {
    createPayinOrder,
    queryPayinOrder,
    verifyWebhookSignature,
    isPayinSuccess,
    PAYIN_STATE,
    PAYOUT_STATE,
} from "../utils/sunpay.js";

const MIN_DEPOSIT_AMOUNT = 10; // gateway minimum per API docs
const MAX_DEPOSIT_AMOUNT = Number(process.env.SUNPAY_MAX_DEPOSIT_AMOUNT) || 100000;
const MAX_PENDING_DEPOSITS_PER_USER = 5;

const payinNotifyUrl = () =>
    process.env.SUNPAY_NOTIFY_URL ||
    (process.env.PUBLIC_API_URL
        ? `${process.env.PUBLIC_API_URL.replace(/\/+$/, "")}/api/payments/webhook/payin`
        : undefined);

const payoutNotifyUrl = () =>
    process.env.SUNPAY_PAYOUT_NOTIFY_URL ||
    (process.env.PUBLIC_API_URL
        ? `${process.env.PUBLIC_API_URL.replace(/\/+$/, "")}/api/payments/webhook/payout`
        : undefined);

// Unique merchant order reference (gateway max: 64 chars)
const generateMerchantOrderNo = (prefix) =>
    `${prefix}${Date.now()}${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

// Settles a payin: flips the order PENDING -> SUCCESS atomically (webhooks are
// at-least-once, so this guard is what prevents double-crediting), then writes
// the VERIFIED Transaction record and credits the wallet + referral rewards.
// Returns { settled: boolean, order }.
const settleDeposit = async (order, gatewayData = {}) => {
    const creditedAmount = Number(gatewayData.actualAmount || gatewayData.amount || order.amount);

    const updated = await PaymentOrder.findOneAndUpdate(
        { _id: order._id, status: "PENDING" },
        {
            $set: {
                status: "SUCCESS",
                gatewayState: PAYIN_STATE.SUCCESS,
                gatewayOrderNo: gatewayData.gatewayOrderNo || order.gatewayOrderNo,
                utr: gatewayData.utr || undefined,
                settledAmount: creditedAmount,
                paidAt: gatewayData.paidAt ? new Date(gatewayData.paidAt) : new Date(),
                gatewayPayload: gatewayData,
            },
        },
        { new: true }
    );

    if (!updated) {
        // Already settled/failed by a previous delivery — safe no-op.
        return { settled: false, order };
    }

    try {
        const user = await User.findById(order.userId, "user_id user_name referrerId").lean();
        if (!user) {
            console.error(`[payment] user ${order.userId} missing for settled deposit ${order.merchantOrderNo}`);
            return { settled: true, order: updated };
        }

        // Record a VERIFIED DEPOSIT Transaction so gateway deposits show up in
        // the admin transaction list and dashboard revenue stats like manual ones.
        const transaction = await Transaction.create({
            account_holder_name: user.user_name || "SunPay Deposit",
            admin_name: "SUNPAY_GATEWAY",
            amount: creditedAmount,
            upi_id: gatewayData.payerVpa || gatewayData.upiId || "sunpay",
            user_id: user.user_id,
            upi_transaction_id: updated.utr || updated.gatewayOrderNo || updated.merchantOrderNo,
            comment: `Auto-verified SunPay deposit | Order ${updated.merchantOrderNo}`,
            status: "VERIFIED",
            type: "DEPOSIT",
        });

        updated.transactionId = transaction._id;
        await updated.save();

        await creditDepositToWallet(user, creditedAmount, transaction._id);
    } catch (err) {
        // Order is already marked SUCCESS; log loudly for manual reconciliation
        // rather than rolling back (retrying the webhook re-enters here and the
        // Transaction unique index keeps this idempotent).
        console.error(`[payment] post-settlement crediting failed for ${order.merchantOrderNo}:`, err);
    }

    return { settled: true, order: updated };
};

// POST /api/payments/deposit — authenticated user starts a gateway deposit and
// gets back the cashier URL to open.
export const createDeposit = async (req, res) => {
    try {
        const amount = Number(req.body?.amount);
        if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_AMOUNT || amount > MAX_DEPOSIT_AMOUNT) {
            return res.status(400).json({
                success: false,
                message: `Amount must be between ₹${MIN_DEPOSIT_AMOUNT} and ₹${MAX_DEPOSIT_AMOUNT}`,
            });
        }

        const user = await User.findById(req.user?.id, "user_id user_name email_id mobile_number").lean();
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const pendingCount = await PaymentOrder.countDocuments({ userId: user._id, kind: "PAYIN", status: "PENDING" });
        if (pendingCount >= MAX_PENDING_DEPOSITS_PER_USER) {
            return res.status(429).json({
                success: false,
                message: "You have too many pending deposits. Complete or wait for them to expire.",
            });
        }

        const merchantOrderNo = generateMerchantOrderNo("DEP");
        const order = await PaymentOrder.create({
            merchantOrderNo,
            kind: "PAYIN",
            userId: user._id,
            user_id: user.user_id,
            amount,
            status: "PENDING",
        });

        try {
            const data = await createPayinOrder({
                merchantOrderNo,
                amount: amount.toFixed(2),
                currency: "INR",
                payinName: user.user_name,
                payinPhone: user.mobile_number,
                payinEmail: user.email_id,
                notifyUrl: payinNotifyUrl(),
                returnUrl: process.env.SUNPAY_RETURN_URL || undefined,
            });

            order.gatewayOrderNo = data.gatewayOrderNo;
            order.cashierUrl = data.cashierUrl;
            order.gatewayState = data.payinState;
            await order.save();

            return res.status(201).json({
                success: true,
                message: "Deposit order created",
                data: {
                    merchantOrderNo: order.merchantOrderNo,
                    gatewayOrderNo: order.gatewayOrderNo,
                    cashierUrl: order.cashierUrl,
                    amount: order.amount,
                    status: order.status,
                },
            });
        } catch (gatewayErr) {
            order.status = "FAILED";
            order.gatewayPayload = { error: gatewayErr.message, gatewayCode: gatewayErr.gatewayCode };
            await order.save();
            console.error(`[payment] payin create failed for ${merchantOrderNo}:`, gatewayErr.message);
            return res.status(502).json({
                success: false,
                message: "Could not start the payment session. Please try again.",
            });
        }
    } catch (error) {
        console.error("Create deposit error:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

// GET /api/payments/deposit/:merchantOrderNo/status — app polls this while the
// user is on the cashier page. If still pending locally we ask the gateway,
// which also self-heals when a webhook was missed.
export const getDepositStatus = async (req, res) => {
    try {
        const { merchantOrderNo } = req.params;
        const order = await PaymentOrder.findOne({ merchantOrderNo });
        if (!order || String(order.userId) !== String(req.user?.id)) {
            return res.status(404).json({ success: false, message: "Deposit not found" });
        }

        if (order.status === "PENDING") {
            try {
                const data = await queryPayinOrder(order.merchantOrderNo);
                if (data?.isPaid || data?.payinState === PAYIN_STATE.SUCCESS) {
                    await settleDeposit(order, data);
                } else if (data?.payinState === PAYIN_STATE.FAILED || data?.payinState === PAYIN_STATE.EXPIRED) {
                    order.status = data.payinState === PAYIN_STATE.EXPIRED ? "EXPIRED" : "FAILED";
                    order.gatewayState = data.payinState;
                    order.gatewayPayload = data;
                    await order.save();
                }
            } catch (err) {
                // Query failure is non-fatal — webhook may still land; report last known state.
                console.error(`[payment] status query failed for ${merchantOrderNo}:`, err.message);
            }
        }

        const fresh = await PaymentOrder.findById(order._id, "merchantOrderNo status gatewayState amount utr paidAt cashierUrl").lean();
        return res.status(200).json({ success: true, data: fresh });
    } catch (error) {
        console.error("Get deposit status error:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

// GET /api/payments/deposits — the caller's own gateway deposit history.
export const listMyDeposits = async (req, res) => {
    try {
        const deposits = await PaymentOrder.find({ userId: req.user?.id, kind: "PAYIN" })
            .sort({ created_at: -1 })
            .limit(50)
            .select("merchantOrderNo amount status utr paidAt cashierUrl created_at")
            .lean();

        res.status(200).json({ success: true, data: deposits });
    } catch (error) {
        console.error("List deposits error:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

// POST /api/payments/webhook/payin — signed gateway callback. Signature is the
// only auth here; the gateway retries up to 5x unless we answer 200 SUCCESS.
export const payinWebhook = async (req, res) => {
    const payload = req.body || {};

    if (!verifyWebhookSignature(payload)) {
        console.warn("[payment] payin webhook rejected: invalid signature");
        return res.status(400).send("INVALID_SIGN");
    }

    try {
        const merchantOrderNo = payload.merchantOrderNo || payload.orderNo;
        const order = await PaymentOrder.findOne({
            $or: [
                { merchantOrderNo },
                ...(payload.gatewayOrderNo ? [{ gatewayOrderNo: payload.gatewayOrderNo }] : []),
            ],
        });

        // Unknown order — ack anyway so the gateway stops retrying noise.
        if (!order) {
            console.warn(`[payment] payin webhook for unknown order ${merchantOrderNo}`);
            return res.status(200).send("SUCCESS");
        }

        if (isPayinSuccess(payload)) {
            await settleDeposit(order, payload);
        } else {
            const state = Number(payload.payinState ?? payload.status);
            if (state === PAYIN_STATE.FAILED || state === PAYIN_STATE.EXPIRED) {
                await PaymentOrder.findOneAndUpdate(
                    { _id: order._id, status: "PENDING" },
                    {
                        $set: {
                            status: state === PAYIN_STATE.EXPIRED ? "EXPIRED" : "FAILED",
                            gatewayState: state,
                            gatewayPayload: payload,
                        },
                    }
                );
            }
        }

        return res.status(200).send("SUCCESS");
    } catch (error) {
        // 500 -> gateway retries (at-least-once); the settle guard keeps it safe.
        console.error("[payment] payin webhook processing error:", error);
        return res.status(500).send("ERROR");
    }
};

// POST /api/payments/webhook/payout — keeps payout order state in sync for when
// the withdrawal feature ships; only signature + status bookkeeping today.
export const payoutWebhook = async (req, res) => {
    const payload = req.body || {};

    if (!verifyWebhookSignature(payload)) {
        console.warn("[payment] payout webhook rejected: invalid signature");
        return res.status(400).send("INVALID_SIGN");
    }

    try {
        const merchantOrderNo = payload.merchantOrderNo || payload.orderNo;
        const state = Number(payload.cashState ?? payload.state);
        const status =
            state === PAYOUT_STATE.SUCCESS ? "SUCCESS"
            : state === PAYOUT_STATE.FAILED || state === PAYOUT_STATE.REJECTED ? "FAILED"
            : "PENDING";

        await PaymentOrder.findOneAndUpdate(
            {
                kind: "PAYOUT",
                $or: [
                    { merchantOrderNo },
                    ...(payload.gatewayOrderNo ? [{ gatewayOrderNo: payload.gatewayOrderNo }] : []),
                ],
            },
            {
                $set: {
                    status,
                    gatewayState: state,
                    utr: payload.utr || undefined,
                    gatewayPayload: payload,
                },
            }
        );

        return res.status(200).send("SUCCESS");
    } catch (error) {
        console.error("[payment] payout webhook processing error:", error);
        return res.status(500).send("ERROR");
    }
};
