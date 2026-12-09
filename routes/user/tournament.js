// Package Imports
import express from "express";

// Custom imports
import Tournament from '../../models/tournament.js';
import { authenticateToken } from '../../utils/usersUtils.js';

const router = express.Router();

// Public (unauthenticated) route: only the fields the user app renders are sent.
// winning_codes, tickets, products and the raw tickets_count stay server-side;
// availability is exposed as tickets_remaining instead.
const PUBLIC_TOURNAMENT_FIELDS = 'name description logo status ticket_price tickets_count tickets_sold total_gold_grams total_silver_grams createdAt';

const toPublicTournament = ({ tickets_count, ...tournament }) => ({
    ...tournament,
    tickets_remaining: Math.max(0, (tickets_count || 0) - (tournament.tickets_sold || 0)),
});

// Route to get all tournaments of a game
router.get('/', async (req, res) => {
    try {
        const tournaments = await Tournament.find()
            .select(PUBLIC_TOURNAMENT_FIELDS)
            .sort({ created_at: -1 }) // Sort by latest created
            .lean();

        res.status(200).json({
            success: true,
            message: 'Tournaments fetched successfully',
            data: tournaments.map(toPublicTournament),
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Get tournament
router.get('/:tournamentId', async (req, res) => {
    try {
        const { tournamentId } = req.params;
        const tournament = await Tournament.findById(tournamentId)
            .select(PUBLIC_TOURNAMENT_FIELDS)
            .lean();

        if (!tournament) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }
        res.status(200).json({
            success: true,
            message: 'Tournament fetched successfully',
            data: toPublicTournament(tournament),
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

export { router as userTournamentRoute };
