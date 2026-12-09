// Package Imports
import express from "express"

// Custom imports
import Game from "../../models/game.js";
import Tournament from '../../models/tournament.js';
import { isAdminLoggedIn } from "./admin.js";
import { isValidObjectId, pick, sendServerError } from "../../utils/adminHelpers.js";

const router = express.Router();

// Fields an admin may set through the create/update forms. Ticket pools, winning
// codes, product links and gram totals are managed by the ticket/product flows
// and must never be overwritten through this generic endpoint (mass assignment).
const EDITABLE_FIELDS = ["name", "description", "logo", "status", "tournament_value", "userInterest"];
const STATUSES = ["ACTIVE", "INACTIVE"];

const validateTournamentInput = (input, { requireName }) => {
    if (requireName && (typeof input.name !== "string" || !input.name.trim())) return "Tournament name is required";
    if (input.name !== undefined && (typeof input.name !== "string" || !input.name.trim())) return "Tournament name cannot be empty";
    for (const field of ["description", "logo"]) {
        if (input[field] !== undefined && typeof input[field] !== "string") return `${field} must be a string`;
    }
    if (input.status !== undefined && !STATUSES.includes(input.status)) return "Status must be ACTIVE or INACTIVE";
    for (const field of ["tournament_value", "userInterest"]) {
        if (input[field] !== undefined && input[field] !== "") {
            const value = Number(input[field]);
            if (!Number.isFinite(value) || value < 0) return `${field} must be a non-negative number`;
            input[field] = value;
        } else {
            delete input[field];
        }
    }
    return null;
};

// Attach `{ game: { _id, name } | null }` to each tournament with one query.
const withGames = async (tournaments) => {
    const ids = tournaments.map((t) => t._id);
    const games = await Game.find({ tournaments: { $in: ids } }, "name tournaments").lean();
    const byTournament = new Map();
    for (const game of games) {
        for (const tid of game.tournaments || []) {
            if (!byTournament.has(String(tid))) byTournament.set(String(tid), { _id: game._id, name: game.name });
        }
    }
    return tournaments.map((t) => ({ ...t, game: byTournament.get(String(t._id)) || null, gameId: byTournament.get(String(t._id))?._id || "" }));
};

// Create a tournament and link it to its game.
// Response `data` is the created TOURNAMENT (it previously returned the parent
// game, which the panel then rendered as a row of the tournament table).
router.post('/create', isAdminLoggedIn, async (req, res) => {
    try {
        const { gameId } = req.body || {};
        const input = pick(req.body, EDITABLE_FIELDS);

        const validationError = validateTournamentInput(input, { requireName: true });
        if (validationError) return res.status(400).json({ success: false, message: validationError });
        if (!isValidObjectId(gameId)) {
            return res.status(400).json({ success: false, message: 'A valid game must be selected' });
        }

        // Validate the game BEFORE saving so a bad gameId never leaves an orphan tournament.
        const game = await Game.findById(gameId, "name").lean();
        if (!game) {
            return res.status(404).json({ success: false, message: 'Game not found' });
        }

        const savedTournament = await new Tournament({
            ...input,
            name: input.name.trim(),
            winning_codes: { gold: [], silver: [] },
            tickets: [],
        }).save();

        try {
            await Game.updateOne({ _id: gameId }, { $addToSet: { tournaments: savedTournament._id } });
        } catch (linkErr) {
            // Compensate so we never keep a tournament that no game references.
            await Tournament.deleteOne({ _id: savedTournament._id }).catch(() => {});
            throw linkErr;
        }

        const data = { ...savedTournament.toObject(), game: { _id: game._id, name: game.name }, gameId: game._id };
        res.status(201).json({
            success: true,
            message: 'Tournament created and added to game successfully',
            data,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to create tournament', 'create tournament');
    }
});

// Route to get all tournaments (ticket documents are NOT populated — a tournament
// can own tens of thousands of tickets; the list only needs counts).
router.get('/', isAdminLoggedIn, async (req, res) => {
    try {
        const tournaments = await Tournament.find()
            .select('-tickets -winning_codes')
            .populate('products', 'name type weight quantity')
            .sort({ createdAt: -1 })
            .lean();

        res.status(200).json({
            success: true,
            message: 'Tournaments fetched successfully',
            data: await withGames(tournaments),
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch tournaments', 'list tournaments');
    }
});

// Route to get tournament list for dropdown selection
router.get('/list/tournaments', isAdminLoggedIn, async (req, res) => {
    try {
        const tournamentNames = await Tournament.find({}, 'name status').sort({ name: 1 }).lean();

        res.status(200).json({
            success: true,
            message: 'Tournament names fetched successfully',
            data: tournamentNames.map(t => ({ _id: t._id, name: t.name, status: t.status })),
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch tournaments', 'list tournament names');
    }
});

// Route to get products grouped by tournament for dropdown selection
router.get('/list/tournament-products', isAdminLoggedIn, async (req, res) => {
    try {
        const tournaments = await Tournament.find()
            .populate('products', 'name')
            .select('name products')
            .sort({ name: 1 });

        const groupedProducts = tournaments.map(tournament => ({
            tournamentId: tournament._id,
            tournamentName: tournament.name,
            products: tournament.products.filter(Boolean).map(p => ({ _id: p._id, name: p.name }))
        }));

        res.status(200).json({
            success: true,
            message: 'Products grouped by tournament fetched successfully',
            data: groupedProducts,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch tournament products', 'tournament products');
    }
});

// Get tournament
router.get('/:tournamentId', isAdminLoggedIn, async (req, res) => {
    try {
        const { tournamentId } = req.params;
        if (!isValidObjectId(tournamentId)) {
            return res.status(400).json({ success: false, message: 'Invalid tournament id' });
        }
        const tournament = await Tournament.findById(tournamentId)
            .select('-tickets')
            .populate('products')
            .lean();

        if (!tournament) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }
        const [data] = await withGames([tournament]);
        res.status(200).json({
            success: true,
            message: 'Tournament fetched successfully',
            data,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch tournament', 'get tournament');
    }
});


// Route to update a tournament (and optionally move it to another game)
router.put('/:tournamentId', isAdminLoggedIn, async (req, res) => {
    try {
        const { tournamentId } = req.params;
        if (!isValidObjectId(tournamentId)) {
            return res.status(400).json({ success: false, message: 'Invalid tournament id' });
        }

        const updates = pick(req.body, EDITABLE_FIELDS);
        const validationError = validateTournamentInput(updates, { requireName: false });
        if (validationError) return res.status(400).json({ success: false, message: validationError });
        if (updates.name) updates.name = updates.name.trim();

        const { gameId } = req.body || {};
        let targetGame = null;
        if (gameId !== undefined && gameId !== "") {
            if (!isValidObjectId(gameId)) {
                return res.status(400).json({ success: false, message: 'Invalid game id' });
            }
            targetGame = await Game.findById(gameId, "name").lean();
            if (!targetGame) return res.status(404).json({ success: false, message: 'Game not found' });
        }

        const updatedTournament = await Tournament.findByIdAndUpdate(
            tournamentId,
            { $set: updates },
            { new: true, runValidators: true }
        )
            .select('-tickets -winning_codes')
            .populate('products', 'name type weight quantity')
            .lean();

        if (!updatedTournament) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }

        if (targetGame) {
            // Link to the new game first, then unlink from any other game, so the
            // tournament is never left without a parent game.
            await Game.updateOne({ _id: targetGame._id }, { $addToSet: { tournaments: updatedTournament._id } });
            await Game.updateMany(
                { _id: { $ne: targetGame._id }, tournaments: updatedTournament._id },
                { $pull: { tournaments: updatedTournament._id } }
            );
        }

        const [data] = await withGames([updatedTournament]);
        res.status(200).json({
            success: true,
            message: 'Tournament updated successfully',
            data,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to update tournament', 'update tournament');
    }
});

// Route to delete a tournament
router.delete('/:tournamentId', isAdminLoggedIn, async (req, res) => {
    try {
        const { tournamentId } = req.params;
        if (!isValidObjectId(tournamentId)) {
            return res.status(400).json({ success: false, message: 'Invalid tournament id' });
        }
        const deletedTournament = await Tournament.findByIdAndDelete(tournamentId);

        if (!deletedTournament) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }
        // Drop dangling references so games never point at a deleted tournament.
        await Game.updateMany({ tournaments: deletedTournament._id }, { $pull: { tournaments: deletedTournament._id } });

        res.status(200).json({
            success: true,
            message: 'Tournament deleted successfully'
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to delete tournament', 'delete tournament');
    }
});

export { router as tournamentRoute };
