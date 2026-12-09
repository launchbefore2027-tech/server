// Package Imports
import express from "express";

// Custom imports
import Game from "../../models/game.js";
import { authenticateToken } from '../../utils/usersUtils.js';

const router = express.Router();

// Route to get all games
router.get('/', async (req, res) => {
    try {
        const games = await Game.find();
        res.status(200).json({ success: true, message: "Games Fetched Sucessfully", data: games });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// Route to get a single game by ID
router.get('/:gameId', async (req, res) => {
    try {
        const { gameId } = req.params;
        const game = await Game.findById(gameId);

        if (!game) return res.status(404).json({ success: false, error: "Game not found" });

        res.status(200).json({ success: true, message: "Game Fetched Sucessfully", data: game });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

export { router as userGameRoute };