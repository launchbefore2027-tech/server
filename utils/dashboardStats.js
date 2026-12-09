// Aggregations behind the admin dashboard KPIs and charts.
// Every number here is computed from real collections — nothing is estimated.
// Each chart is computed independently (Promise.allSettled) so one failing
// aggregation marks only that chart as unavailable instead of failing the page.

import mongoose from "mongoose";
import User from "../models/user.js";
import Tournament from "../models/tournament.js";
import Redemption from "../models/redemption.js";
import Transaction from "../models/transaction.js";
import Ticket from "../models/ticket.js";
import { MOCK_WINNING_CODE_PREFIX } from "./tournamentPrizes.js";

export const DASHBOARD_TIMEZONE = "Asia/Kolkata";
export const ALLOWED_RANGES = [7, 30, 90, 180, 365];
const DEFAULT_RANGE = 30;
const TOP_TOURNAMENTS = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

export const parseRange = (value) => {
    const days = parseInt(value, 10);
    return ALLOWED_RANGES.includes(days) ? days : DEFAULT_RANGE;
};

// Daily buckets for short ranges, weekly up to ~6 months, monthly beyond.
export const granularityFor = (days) => (days <= 31 ? "day" : days <= 180 ? "week" : "month");

// "YYYY-MM-DD" for a Date in the dashboard timezone.
const dayKey = (date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: DASHBOARD_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

// Map a "YYYY-MM-DD" day to its bucket key for the given granularity.
export const bucketKeyForDay = (day, granularity) => {
    if (granularity === "day") return day;
    if (granularity === "month") return day.slice(0, 7);
    // Week buckets start on Monday.
    const [y, m, d] = day.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    const offset = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - offset);
    return date.toISOString().slice(0, 10);
};

// Every bucket key in [start, end] so gaps render as real zeros.
export const buildBuckets = (start, end, granularity) => {
    const keys = [];
    const seen = new Set();
    for (let t = start.getTime(); t <= end.getTime() + DAY_MS; t += DAY_MS) {
        const day = dayKey(new Date(Math.min(t, end.getTime())));
        const key = bucketKeyForDay(day, granularity);
        if (!seen.has(key)) {
            seen.add(key);
            keys.push(key);
        }
    }
    return keys;
};

const rangeBounds = (days) => {
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * DAY_MS);
    // Start of that day in the dashboard timezone (approximate via UTC midnight of the local date).
    const startDay = dayKey(start);
    const startDate = new Date(`${startDay}T00:00:00+05:30`);
    return { start: startDate, end };
};

// $ifNull(createdAt-like field, ObjectId timestamp) — older documents may lack timestamps.
const createdExpr = (field) => ({ $ifNull: [`$${field}`, { $toDate: "$_id" }] });

const dailyStage = (field) => [
    { $addFields: { __created: createdExpr(field) } },
];

const matchRange = (start, end) => ({ $match: { __created: { $gte: start, $lte: end } } });

// ObjectIds embed their creation time, so an _id range is an indexed pre-filter
// for "created in [start, end]" on collections whose timestamp field may be
// missing on old documents. One day of slack on each side; the exact
// timestamp filter (matchRange) still runs afterwards.
const oidAt = (date) => mongoose.Types.ObjectId.createFromTime(Math.floor(date.getTime() / 1000));
const idRange = (start, end) => ({
    _id: { $gte: oidAt(new Date(start.getTime() - DAY_MS)), $lte: oidAt(new Date(end.getTime() + DAY_MS)) },
});

const dayGroupId = { $dateToString: { format: "%Y-%m-%d", date: "$__created", timezone: DASHBOARD_TIMEZONE } };

// Fold [{ _id: "YYYY-MM-DD", ...values }] into bucket rows with zero-filled gaps.
export const foldIntoBuckets = (dailyRows, bucketKeys, granularity, valueKeys) => {
    const rows = new Map(bucketKeys.map((key) => [key, Object.fromEntries(valueKeys.map((k) => [k, 0]))]));
    for (const row of dailyRows) {
        const key = bucketKeyForDay(row._id, granularity);
        const target = rows.get(key);
        if (!target) continue;
        for (const k of valueKeys) target[k] += Number(row[k]) || 0;
    }
    return bucketKeys.map((key) => {
        const values = rows.get(key);
        for (const k of valueKeys) values[k] = Math.round(values[k] * 100) / 100;
        return { period: key, ...values };
    });
};

const isMockCodeExpr = {
    $regexMatch: { input: { $ifNull: ["$winning_code", ""] }, regex: `^${MOCK_WINNING_CODE_PREFIX}` },
};
// A ticket counts as sold when a real player holds it (mock prize tickets carry a
// display name in `user` but were never purchased).
const isSoldExpr = { $and: [{ $ne: [{ $ifNull: ["$user", ""] }, ""] }, { $not: [isMockCodeExpr] }] };

async function userRegistrations(ctx) {
    const rows = await User.aggregate([
        { $match: idRange(ctx.start, ctx.end) },
        ...dailyStage("createdAt"),
        matchRange(ctx.start, ctx.end),
        { $group: { _id: dayGroupId, registrations: { $sum: 1 } } },
    ]);
    const series = foldIntoBuckets(rows, ctx.buckets, ctx.granularity, ["registrations"]);
    return { series, total: series.reduce((s, r) => s + r.registrations, 0) };
}

async function verifiedDeposits(ctx) {
    const rows = await Transaction.aggregate([
        { $match: { status: "VERIFIED", type: "DEPOSIT", ...idRange(ctx.start, ctx.end) } },
        ...dailyStage("createdAt"),
        matchRange(ctx.start, ctx.end),
        { $group: { _id: dayGroupId, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]);
    const series = foldIntoBuckets(rows, ctx.buckets, ctx.granularity, ["amount", "count"]);
    return {
        series,
        totalAmount: Math.round(series.reduce((s, r) => s + r.amount, 0) * 100) / 100,
        totalCount: series.reduce((s, r) => s + r.count, 0),
    };
}

const CLAIM_STATUSES = ["pending", "processing", "completed", "cancelled", "failed"];

async function claimsByStatus(ctx) {
    // Redemptions always carry created_at (indexed), so match on it directly.
    const rows = await Redemption.aggregate([
        { $match: { created_at: { $gte: ctx.start, $lte: ctx.end } } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const counts = Object.fromEntries(rows.map((r) => [r._id, r.count]));
    const breakdown = CLAIM_STATUSES.map((status) => ({ status, count: counts[status] || 0 }));
    return { breakdown, total: breakdown.reduce((s, r) => s + r.count, 0) };
}

async function metalRedemptions(ctx) {
    const rows = await Redemption.aggregate([
        { $match: { created_at: { $gte: ctx.start, $lte: ctx.end }, status: { $nin: ["cancelled", "failed"] } } },
        { $addFields: { __created: "$created_at" } },
        {
            $group: {
                _id: dayGroupId,
                gold: { $sum: { $cond: [{ $eq: ["$metal_type", "gold"] }, "$amount", 0] } },
                silver: { $sum: { $cond: [{ $eq: ["$metal_type", "silver"] }, "$amount", 0] } },
            },
        },
    ]);
    const series = foldIntoBuckets(rows, ctx.buckets, ctx.granularity, ["gold", "silver"]);
    return {
        unit: "mg",
        series,
        totalGold: series.reduce((s, r) => s + r.gold, 0),
        totalSilver: series.reduce((s, r) => s + r.silver, 0),
    };
}

// Current ticket inventory per tournament (not time-bound: tickets carry no
// purchase timestamp, so a sales-over-time series cannot be derived honestly).
// Index-backed instead of one $group over the whole tickets collection:
//   distinct(tournament_id) + countDocuments per tournament use the
//   {tournament_id, ...} indexes (DISTINCT_SCAN / COUNT_SCAN), and only the
//   tickets actually held by someone (a small minority) are fetched.
async function ticketSalesByTournament() {
    const ids = (await Ticket.distinct("tournament_id")).filter((id) => id);
    const totals = await Promise.all(ids.map(async (id) => ({ id, total: await Ticket.countDocuments({ tournament_id: id }) })));
    const top = totals.sort((a, b) => b.total - a.total).slice(0, TOP_TOURNAMENTS);

    const held = await Promise.all(
        top.map(({ id }) =>
            Ticket.aggregate([
                { $match: { tournament_id: id, user: { $gt: "" } } },
                {
                    $group: {
                        _id: null,
                        sold: { $sum: { $cond: [isSoldExpr, 1, 0] } },
                        salesValue: { $sum: { $cond: [isSoldExpr, { $ifNull: ["$price", 0] }, 0] } },
                    },
                },
            ])
        )
    );

    const validIds = top.map((t) => t.id).filter((id) => /^[a-f\d]{24}$/i.test(id));
    const tournaments = await Tournament.find({ _id: { $in: validIds } }, "name").lean();
    const names = new Map(tournaments.map((t) => [String(t._id), t.name]));
    const breakdown = top.map(({ id, total }, i) => {
        const sold = held[i][0]?.sold ?? 0;
        return {
            tournamentId: id,
            tournament: names.get(id) || "Deleted tournament",
            sold,
            available: Math.max(0, total - sold),
            total,
            salesValue: held[i][0]?.salesValue ?? 0,
        };
    });
    return { breakdown, limit: TOP_TOURNAMENTS };
}

const settle = (result) =>
    result.status === "fulfilled"
        ? { available: true, ...result.value }
        : (console.error("[dashboard] chart failed:", result.reason), { available: false, error: "This metric could not be loaded" });

export async function getDashboardCharts({ days } = {}) {
    const range = parseRange(days);
    const granularity = granularityFor(range);
    const { start, end } = rangeBounds(range);
    const ctx = { start, end, granularity, buckets: buildBuckets(start, end, granularity) };

    const [registrations, deposits, claims, metals, tickets] = await Promise.allSettled([
        userRegistrations(ctx),
        verifiedDeposits(ctx),
        claimsByStatus(ctx),
        metalRedemptions(ctx),
        ticketSalesByTournament(),
    ]);

    return {
        range: { days: range, granularity, start: start.toISOString(), end: end.toISOString(), timezone: DASHBOARD_TIMEZONE },
        userRegistrations: settle(registrations),
        verifiedDeposits: settle(deposits),
        claimsByStatus: settle(claims),
        metalRedemptions: settle(metals),
        ticketSalesByTournament: settle(tickets),
    };
}

export async function getDashboardSummary() {
    const [verifiedUsersCount, totalUsers, activeTournaments, activeClaims, revenue, deposits] = await Promise.all([
        User.countDocuments({ verified: true }),
        User.estimatedDocumentCount(),
        Tournament.countDocuments({ status: "ACTIVE" }),
        Redemption.countDocuments({ status: { $in: ["pending", "processing"] } }),
        // Original KPI kept for backward compatibility: sum of ALL transactions
        // regardless of status/type (includes pending and rejected ones).
        Transaction.aggregate([{ $group: { _id: null, totalRevenue: { $sum: "$amount" } } }]),
        Transaction.aggregate([
            { $match: { status: "VERIFIED", type: "DEPOSIT" } },
            { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
    ]);

    return {
        verifiedUsersCount,
        totalUsers,
        activeTournaments,
        activeClaims,
        totalRevenue: revenue[0]?.totalRevenue || 0,
        verifiedDeposits: deposits[0]?.total || 0,
    };
}
