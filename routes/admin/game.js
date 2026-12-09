// Package Imports
import express from "express"

// Custom imports
import Game from "../../models/game.js";
import { isAdminLoggedIn } from "./admin.js";
import { isValidObjectId, pick, sendServerError } from "../../utils/adminHelpers.js";

const router = express.Router();

// Tournament links are managed by the tournament endpoints, so `tournaments` is
// deliberately not assignable from the game form (mass-assignment guard).
const EDITABLE_FIELDS = ['name', 'description', 'logo', 'category', 'status'];

// Route to add a new game
router.post('/create', isAdminLoggedIn, async (req, res) => {
    try {
        const game = new Game(pick(req.body, EDITABLE_FIELDS));
        const savedGame = await game.save();
        res.status(201).json({ success: true, message: "Game Created Sucessfully", data: savedGame });
    } catch (error) {
        sendServerError(res, error, 'Failed to create game', 'create game');
    }
});

// Route to get all games
router.get('/', isAdminLoggedIn, async (req, res) => {
    try {
        const games = await Game.find().sort({ createdAt: -1 });
        res.status(200).json({ success: true, message: "Games Fetched Sucessfully", data: games });
    } catch (error) {
        sendServerError(res, error, 'Failed to fetch games', 'list games');
    }
});

// Route to get a single game by ID
router.get('/:gameId', isAdminLoggedIn, async (req, res) => {
    try {
        const { gameId } = req.params;
        if (!isValidObjectId(gameId)) return res.status(400).json({ success: false, message: "Invalid game id" });
        const game = await Game.findById(gameId);

        if (!game) return res.status(404).json({ success: false, error: "Game not found", message: "Game not found" });

        res.status(200).json({ success: true, message: "Game Fetched Sucessfully", data: game });
    } catch (error) {
        sendServerError(res, error, 'Failed to fetch game', 'get game');
    }
});

// Route to update a game
router.put('/:gameId', isAdminLoggedIn, async (req, res) => {
    try {
        const { gameId } = req.params;
        if (!isValidObjectId(gameId)) return res.status(400).json({ success: false, message: "Invalid game id" });

        const updatedGame = await Game.findByIdAndUpdate(
            gameId,
            { $set: pick(req.body, EDITABLE_FIELDS) },
            { new: true, runValidators: true }
        );
        if (!updatedGame) return res.status(404).json({ success: false, error: "Game not found", message: "Game not found" });
        res.status(200).json({ success: true, message: "Game Updated Sucessfully", data: updatedGame });
    } catch (error) {
        sendServerError(res, error, 'Failed to update game', 'update game');
    }
});

// Route to delete a game
router.delete('/:gameId', isAdminLoggedIn, async (req, res) => {
    try {
        const { gameId } = req.params;
        if (!isValidObjectId(gameId)) return res.status(400).json({ success: false, message: "Invalid game id" });
        const deletedGame = await Game.findByIdAndDelete(gameId);
        if (!deletedGame) return res.status(404).json({ success: false, error: "Game not found", message: "Game not found" });
        res.status(200).json({ success: true, message: "Game Deleted successfully" });
    } catch (error) {
        sendServerError(res, error, 'Failed to delete game', 'delete game');
    }
});

export { router as gameRoute };
