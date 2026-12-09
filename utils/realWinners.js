// Package Imports
import mongoose from "mongoose";

// Custom imports
import AppMetaData from "../models/appMetaData.js";
import Tournament from "../models/tournament.js";
import User from "../models/user.js";
import { MOCK_WINNING_CODE_PREFIX } from "./tournamentPrizes.js";

const APP_METADATA_ID = 'app_metadata';

// A real prize ticket: GOLD/SILVER result with a genuine (non-mock) winning code
// that has been bought by a user.
export const isRealPrizeTicket = (ticket) =>
    !!ticket &&
    (ticket.result === 'GOLD' || ticket.result === 'SILVER') &&
    typeof ticket.winning_code === 'string' &&
    ticket.winning_code !== '' &&
    !ticket.winning_code.startsWith(MOCK_WINNING_CODE_PREFIX) &&
    !!ticket.user;

/**
 * Append a verified winner to app_metadata.real_winners.
 *
 * Idempotent: the $push only applies when no entry with this ticket_id exists,
 * in the same atomic update, so re-claims and concurrent requests never add duplicates
 * and existing winners (from this or earlier tournaments) are never overwritten.
 *
 * Returns true when a new winner was appended, false otherwise. Never throws, so a
 * failure here can't break the claim flow that calls it.
 */
export const recordRealWinner = async (ticket, { wonAt } = {}) => {
    try {
        if (!isRealPrizeTicket(ticket)) return false;

        // Only users that actually exist count as verified winners
        const user = await User.findOne({ user_id: ticket.user }, 'user_id user_name').lean();
        if (!user) return false;

        const tournamentId = String(ticket.tournament_id || '');
        const tournament = mongoose.Types.ObjectId.isValid(tournamentId)
            ? await Tournament.findById(tournamentId, 'name').lean()
            : null;

        const ticketId = String(ticket._id);
        const weight = Number(ticket.result === 'GOLD' ? ticket.gold_weight : ticket.silver_weight) || 0;

        const result = await AppMetaData.updateOne(
            { _id: APP_METADATA_ID, 'real_winners.ticket_id': { $ne: ticketId } },
            {
                $push: {
                    real_winners: {
                        ticket_id: ticketId,
                        tournament_id: tournamentId,
                        tournament_name: tournament?.name || '',
                        user_id: user.user_id,
                        user_name: user.user_name || '',
                        result: ticket.result,
                        weight,
                        winning_code: ticket.winning_code,
                        won_at: wonAt || new Date(),
                    },
                },
            }
        );

        return result.modifiedCount > 0;
    } catch (err) {
        console.error(`Failed to record real winner for ticket ${ticket?._id}:`, err);
        return false;
    }
};
