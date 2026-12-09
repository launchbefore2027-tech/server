// Package Imports
import express from "express";

// Custom imports
import { authenticateToken } from '../../utils/usersUtils.js';
import AppMetaData from "../../models/appMetaData.js";

const router = express.Router();
// Get app metadata (public access - includes all fields)
router.get("/get-app-metadata", async (req, res) => {
    try {
        // Public route: real winners are shown by name only; user ids and prize codes stay server-side
        const metadata = await AppMetaData.findOne({ _id: 'app_metadata' })
            .select('-real_winners.user_id -real_winners.winning_code');

        if (!metadata) {
            return res.status(404).json({
                success: false,
                message: "App metadata not found"
            });
        }

        res.status(200).json({
            success: true,
            data: metadata
        });
    } catch (error) {
        console.error("Error fetching app metadata:", error);
        res.status(500).json({
            success: false,
            message: "Error fetching app metadata",
            error: error.message
        });
    }
});

router.get("/get-gold-silver-price", async (req, res) => {
    try {
        const metadata = await AppMetaData.findOne({ _id: 'app_metadata' });

        if (!metadata) {
            return res.status(404).json({
                success: false,
                message: "App metadata not found"
            });
        }

        res.status(200).json({
            success: true,
            data: {
                goldPrice: metadata?.gold_price,
                silverPrice: metadata?.silver_price,
            }
        });
    } catch (error) {
        console.error("Error fetching app metadata:", error);
        res.status(500).json({
            success: false,
            message: "Error fetching app metadata",
            error: error.message
        });
    }
});

export { router as userAppMetaDataRoute };