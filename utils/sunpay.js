// Package Imports
import axios from "axios";
import crypto from "crypto";

// SunPay (silkpay.live) payment gateway client.
// Thin wrapper around the merchant REST API documented in the gateway console:
//   POST /merchant/api/payin/create      -> cashier URL + order numbers
//   POST /merchant/api/payin/query       -> live status / auto-settle
//   POST /merchant/api/payout/create     -> V2 IMPS bank / V3 direct UPI payout
//   POST /merchant/api/payout/query      -> payout status
//   GET  /merchant/api/balance           -> wallet telemetry
// Inbound webhooks are MD5-signed with the API token (see verifyWebhookSignature).

const DEFAULT_BASE_URL = "https://api.silkpay.live";
const REQUEST_TIMEOUT_MS = 15000;

const getConfig = () => ({
    baseUrl: (process.env.SUNPAY_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    apiToken: process.env.SUNPAY_API_TOKEN || "",
});

const client = () =>
    axios.create({
        baseURL: getConfig().baseUrl,
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
            Authorization: `Bearer ${getConfig().apiToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
        },
    });

// Gateway error shape: { code: <non-zero>, msg: "..." } with code 0 = success.
const call = async (method, path, data) => {
    try {
        const res = await client()[method](path, data);
        const body = res.data;
        if (body && typeof body.code === "number" && body.code !== 0) {
            const err = new Error(body.msg || "Gateway returned non-zero code");
            err.gatewayCode = body.code;
            err.gatewayData = body.data;
            throw err;
        }
        return body?.data ?? body;
    } catch (err) {
        if (err.gatewayCode !== undefined) throw err;
        const gateway = err.response?.data;
        const wrapped = new Error(
            gateway?.msg || `SunPay request failed: ${err.message}`
        );
        wrapped.gatewayCode = gateway?.code ?? err.response?.status ?? 500;
        wrapped.gatewayData = gateway?.data;
        throw wrapped;
    }
};

// ---------- Payin (collections) ----------

// Returns { merchantOrderNo, gatewayOrderNo, cashierUrl, amount, payinState, createdAt }
export const createPayinOrder = (params) =>
    call("post", "/merchant/api/payin/create", params);

// orderNo accepts our merchantOrderNo or the gatewayOrderNo.
// Returns { isPaid, payinState, payinStateName, merchantOrderNo, gatewayOrderNo,
//           amount, actualAmount, utr, paidAt, ... }
export const queryPayinOrder = (orderNo) =>
    call("post", "/merchant/api/payin/query", { orderNo });

// ---------- Payout (disbursements) ----------

// V2 — IMPS/NEFT bank transfer. params: merchantOrderNo, amount, cashNumber
// (account number), ifsc, cashName, cashPhone, bankName, notifyUrl.
export const createBankPayout = (params) =>
    call("post", "/merchant/api/payout/create", { version: "V2", ...params });

// V3 — direct UPI transfer. params: merchantOrderNo, amount, cashNumber
// (VPA e.g. user@okaxis), cashName, cashPhone, notifyUrl.
export const createUpiPayout = (params) =>
    call("post", "/merchant/api/payout/create", { version: "V3", ...params });

export const queryPayoutOrder = (orderNo) =>
    call("post", "/merchant/api/payout/query", { orderNo });

// ---------- Account ----------

export const getBalance = () => call("get", "/merchant/api/balance");

// ---------- Webhook signature (MD5 protocol) ----------

// 1. Drop `sign` and any null/undefined/empty-string fields, sort keys A-Z.
// 2. Join as key=value&... then append &key=<API token>.
// 3. Lowercase MD5 hex digest must equal the incoming `sign`.
export const generateSignature = (data, apiToken) => {
    const secret = apiToken || getConfig().apiToken;
    if (!secret) throw new Error("SUNPAY_API_TOKEN is required for signature");

    const pairs = Object.keys(data)
        .filter((k) => k !== "sign")
        .sort()
        .filter((k) => data[k] !== "" && data[k] !== null && data[k] !== undefined)
        .map((k) => `${k}=${data[k]}`);

    return crypto
        .createHash("md5")
        .update(`${pairs.join("&")}&key=${secret}`, "utf8")
        .digest("hex")
        .toLowerCase();
};

export const verifyWebhookSignature = (payload) => {
    if (!payload || typeof payload !== "object") return false;
    const { sign, ...data } = payload;
    if (!sign || typeof sign !== "string") return false;
    if (!getConfig().apiToken) return false;

    const expected = generateSignature(data);
    const a = Buffer.from(sign.toLowerCase(), "utf8");
    const b = Buffer.from(expected, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// ---------- Shared state decoding ----------

// Payin lifecycle: 1 Pending, 2 Success, 3 Failed, 4 Expired.
export const PAYIN_STATE = { PENDING: 1, SUCCESS: 2, FAILED: 3, EXPIRED: 4 };

// Payout cashState seen in docs: 0 pending, 1 processing/created, 2 processing,
// 3 failed, 4 success, 5 rejected. Treated conservatively below.
export const PAYOUT_STATE = {
    PENDING: 0,
    PROCESSING: 1,
    FAILED: 3,
    SUCCESS: 4,
    REJECTED: 5,
};

// Decide whether a webhook payload reports a completed payin. The docs do not
// publish the exact field list, so accept the documented variants.
export const isPayinSuccess = (payload) =>
    payload?.payinState === PAYIN_STATE.SUCCESS ||
    payload?.payinState === "2" ||
    payload?.isPaid === true ||
    String(payload?.status || "").toLowerCase() === "success";
