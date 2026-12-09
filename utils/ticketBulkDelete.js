// Tournament-scoped bulk ticket deletion.
//
// Safety rules (see routes/admin/ticket.js):
//  - Only tickets whose tournament_id equals the selected tournament are touched.
//  - Tickets held by real players (purchased or claimed) are NEVER deleted: they
//    represent wallet money already spent and back the claim/redemption flows.
//    Only unsold tickets and synthetic mock-winner tickets are removed.
//  - The admin confirms an exact count; if the deletable set changed in between
//    (e.g. someone bought a ticket) the request is rejected so they re-confirm.
//  - One bulk delete per tournament at a time (in-process lock).
//  - Writes run inside a transaction when the MongoDB deployment supports it.

import Ticket from "../models/ticket.js";
import Tournament from "../models/tournament.js";
import { MOCK_WINNING_CODE_PREFIX, sumPrizeGrams } from "./tournamentPrizes.js";
import { withOptionalTransaction } from "./adminHelpers.js";

const CHUNK = 5000;
const MOCK_CODE_RX = new RegExp(`^${MOCK_WINNING_CODE_PREFIX}`);
const CLAIMED = ["CLAIMED", "APPROVED"];

// Tickets that are safe to remove: nobody holds them, or they are mock prizes.
export const deletableFilter = (tournamentId) => ({
    tournament_id: tournamentId,
    $or: [
        { user: { $in: ["", null] } },
        { user: { $exists: false } },
        { winning_code: MOCK_CODE_RX },
    ],
});

// Tickets held by real players (kept).
const soldFilter = (tournamentId) => ({
    tournament_id: tournamentId,
    user: { $nin: ["", null], $exists: true },
    winning_code: { $not: MOCK_CODE_RX },
});

export async function getTournamentTicketSummary(tournamentId) {
    const [total, deletable, sold, claimed, mock] = await Promise.all([
        Ticket.countDocuments({ tournament_id: tournamentId }),
        Ticket.countDocuments(deletableFilter(tournamentId)),
        Ticket.countDocuments(soldFilter(tournamentId)),
        Ticket.countDocuments({ ...soldFilter(tournamentId), claim_status: { $in: CLAIMED } }),
        Ticket.countDocuments({ tournament_id: tournamentId, winning_code: MOCK_CODE_RX }),
    ]);
    return { total, deletable, sold, claimed, mock, available: deletable - mock };
}

const inProgress = new Set();

export class BulkDeleteError extends Error {
    constructor(status, message, extra = {}) {
        super(message);
        this.status = status;
        this.extra = extra;
    }
}

export async function bulkDeleteTournamentTickets(tournamentId, { expectedCount }) {
    if (inProgress.has(tournamentId)) {
        throw new BulkDeleteError(409, "A bulk delete for this tournament is already in progress");
    }
    inProgress.add(tournamentId);
    try {
        const summary = await getTournamentTicketSummary(tournamentId);
        if (summary.deletable !== expectedCount) {
            throw new BulkDeleteError(
                409,
                "The number of deletable tickets changed since you confirmed. Please review and confirm again.",
                { summary }
            );
        }
        if (summary.deletable === 0) {
            return { deletedCount: 0, summary };
        }

        const deletedCount = await withOptionalTransaction(async (session) => {
            const opts = session ? { session } : {};
            const ids = (await Ticket.find(deletableFilter(tournamentId), "_id", opts).lean()).map((t) => t._id);

            let deleted = 0;
            for (let i = 0; i < ids.length; i += CHUNK) {
                const chunk = ids.slice(i, i + CHUNK);
                // Re-apply the safety filter: a ticket bought after the read above is kept.
                const result = await Ticket.deleteMany({ _id: { $in: chunk }, ...deletableFilter(tournamentId) }, opts);
                deleted += result.deletedCount;
            }

            // Keep the tournament document consistent with what is left.
            for (let i = 0; i < ids.length; i += CHUNK) {
                await Tournament.updateOne(
                    { _id: tournamentId },
                    { $pull: { tickets: { $in: ids.slice(i, i + CHUNK) } } },
                    opts
                );
            }
            const remainingPrizes = await Ticket.find(
                { tournament_id: tournamentId, result: { $in: ["GOLD", "SILVER"] } },
                "result gold_weight silver_weight",
                opts
            ).lean();
            const remainingCount = await Ticket.countDocuments({ tournament_id: tournamentId }, opts);
            await Tournament.updateOne(
                { _id: tournamentId },
                {
                    $set: {
                        tickets_count: remainingCount,
                        total_gold_grams: sumPrizeGrams(remainingPrizes, "GOLD", "gold_weight"),
                        total_silver_grams: sumPrizeGrams(remainingPrizes, "SILVER", "silver_weight"),
                    },
                },
                opts
            );
            return deleted;
        });

        return { deletedCount, summary: await getTournamentTicketSummary(tournamentId) };
    } finally {
        inProgress.delete(tournamentId);
    }
}
