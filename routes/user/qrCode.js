import express from "express";
import QRCode from "../../models/qrCode.js";
import { authenticateToken } from "../../utils/usersUtils.js";

const router = express.Router();

router.get('/primary', authenticateToken, async (req, res) => {
    try {
        const primaryQRCode = await QRCode.getPrimaryQRCode();

        if (!primaryQRCode) {
            return res.status(404).json({
                success: false,
                message: "No primary QR code found"
            });
        }

        const userQRCodeData = {
            _id: primaryQRCode._id,
            account_holder_name: primaryQRCode.account_holder_name,
            admin_name: primaryQRCode.admin_name,
            upi_id: primaryQRCode.upi_id,
            description: primaryQRCode.description,
            image_path: primaryQRCode.image_path,
            is_primary: primaryQRCode.is_primary,
            status: primaryQRCode.status
        };

        res.status(200).json({
            success: true,
            message: "Primary QR code retrieved successfully",
            data: userQRCodeData
        });
    } catch (error) {
        console.error("Error fetching primary QR code for user:", error);
        res.status(500).json({
            success: false,
            message: "Failed to retrieve primary QR code",
            error: error.message
        });
    }
});


export { router as userQRCodeRoute };