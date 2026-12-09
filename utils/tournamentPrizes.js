// Custom imports
import Ticket from "../models/ticket.js";
import Tournament from "../models/tournament.js";

// Mock prize tickets are generated with "Mock_<Metal>_Prize_..." codes and a
// pre-filled display name in `user` (see routes/admin/ticket.js).
export const MOCK_WINNING_CODE_PREFIX = 'Mock_';

const PRIZE_TYPES = [
    { result: 'GOLD', weightField: 'gold_weight', codesField: 'gold' },
    { result: 'SILVER', weightField: 'silver_weight', codesField: 'silver' },
];

// Prize weight (grams) encoded in a product winning code: `${type}_${weight}_${timestamp}_${suffix}`
// (see routes/admin/product.js). Returns undefined for empty, mock or malformed codes.
export function weightFromCode(code) {
    const weight = typeof code === 'string' ? code.split('_')[1] : undefined;
    return weight && Number.isFinite(Number(weight)) ? weight : undefined;
}

// Total grams across prize tickets of one result type, rounded to 0.01 g
export function sumPrizeGrams(tickets, result, weightField) {
    const total = tickets
        .filter(ticket => ticket.result === result)
        .reduce((sum, ticket) => sum + (Number(ticket[weightField]) || 0), 0);
    return Math.round(total * 100) / 100;
}

const hasWeight = (value) => value !== undefined && value !== null && value !== '';

/**
 * Bring a tournament's generated prize tickets in line with its winning codes and
 * recompute total_gold_grams / total_silver_grams from them.
 *
 * Needed when products (and so winning codes) are added after tickets were generated:
 * generation then had no codes, leaving prize tickets without a code or weight and the
 * totals at 0. This hands each code-less prize ticket an unused winning code and its
 * weight, fills missing weights on mock prize tickets (first product's weight, same as
 * generation) and writes the totals. Existing codes and weights are never changed.
 *
 * Returns null when the tournament doesn't exist; a no-op summary when it has no tickets.
 */
export async function syncTournamentPrizes(tournamentId, { dryRun = false } = {}) {
    const tournament = await Tournament.findById(tournamentId, 'name tickets winning_codes total_gold_grams total_silver_grams').lean();
    if (!tournament) return null;

    const before = { gold: tournament.total_gold_grams || 0, silver: tournament.total_silver_grams || 0 };
    if (!tournament.tickets?.length) {
        return { name: tournament.name, codesAssigned: 0, ticketUpdates: 0, before, after: before };
    }

    const prizeTickets = await Ticket.find(
        { _id: { $in: tournament.tickets }, result: { $in: ['GOLD', 'SILVER'] } },
        'result winning_code gold_weight silver_weight number'
    ).sort({ number: 1 }).lean();

    const ops = [];
    let codesAssigned = 0;

    for (const { result, weightField, codesField } of PRIZE_TYPES) {
        const codes = tournament.winning_codes?.[codesField] || [];
        // Codes are globally unique (ticket index), so check every ticket, not just this tournament's
        const used = new Set(codes.length ? await Ticket.distinct('winning_code', { winning_code: { $in: codes } }) : []);
        const freeCodes = codes.filter(code => !used.has(code));
        const fallbackWeight = weightFromCode(codes[0]);

        for (const ticket of prizeTickets) {
            if (ticket.result !== result) continue;

            const set = {};
            if (!ticket.winning_code && freeCodes.length) {
                set.winning_code = freeCodes.shift();
                codesAssigned++;
            }
            if (!hasWeight(ticket[weightField])) {
                const weight = weightFromCode(set.winning_code ?? ticket.winning_code) ?? fallbackWeight;
                if (weight !== undefined) set[weightField] = weight;
            }
            if (!Object.keys(set).length) continue;

            ops.push({
                updateOne: {
                    // Guards keep a concurrent sync or claim from having its code/weight replaced
                    filter: {
                        _id: ticket._id,
                        ...(set.winning_code ? { winning_code: { $in: ['', null] } } : {}),
                        ...(set[weightField] !== undefined ? { [weightField]: { $in: ['', null] } } : {}),
                    },
                    update: { $set: set },
                },
            });
            Object.assign(ticket, set);
        }
    }

    const after = {
        gold: sumPrizeGrams(prizeTickets, 'GOLD', 'gold_weight'),
        silver: sumPrizeGrams(prizeTickets, 'SILVER', 'silver_weight'),
    };

    if (!dryRun) {
        if (ops.length) await Ticket.bulkWrite(ops, { ordered: false });
        if (after.gold !== before.gold || after.silver !== before.silver) {
            await Tournament.updateOne(
                { _id: tournament._id },
                { $set: { total_gold_grams: after.gold, total_silver_grams: after.silver } }
            );
        }
    }

    return { name: tournament.name, codesAssigned, ticketUpdates: ops.length, before, after };
}
