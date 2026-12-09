import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import QRCode from "../../models/qrCode.js";
import { isAdminLoggedIn } from "./admin.js";
import { uploadToCloudinary } from "../../utils/cloudinaryUpload.js";

const router = express.Router();

const upload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/gif'];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only JPEG, PNG and GIF are allowed.'));
        }
    },
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB limit
    }
});

router.get('/', isAdminLoggedIn, async (req, res) => {
    try {
        const qrCodes = await QRCode.find()
            .sort({ created_at: -1 })
            .select('account_holder_name admin_name upi_id description image_path is_primary status created_at updated_at');

        res.status(200).json({
            success: true,
            message: "QR codes retrieved successfully",
            data: qrCodes
        });
    } catch (error) {
        console.error("Error fetching QR codes:", error);
        res.status(500).json({
            success: false,
            message: "Failed to retrieve QR codes",
            error: error.message
        });
    }
});

router.get('/:id', isAdminLoggedIn, async (req, res) => {
    try {
        const qrCode = await QRCode.findById(req.params.id);

        if (!qrCode) {
            return res.status(404).json({
                success: false,
                message: "QR code not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "QR code retrieved successfully",
            data: qrCode
        });
    } catch (error) {
        console.error("Error fetching QR code:", error);
        res.status(500).json({
            success: false,
            message: "Failed to retrieve QR code",
            error: error.message
        });
    }
});

router.post('/create', isAdminLoggedIn, upload.single('qr_image'), async (req, res) => {
    try {
        const { account_holder_name, admin_name, upi_id, description, is_primary } = req.body;
        const adminUsername = req.user?.username || 'Unknown Admin';

        if (!account_holder_name || !admin_name || !upi_id || !req.file) {
            return res.status(400).json({
                success: false,
                message: "AccountHolderName, AdminName, upi_id and QR code image are required"
            });
        }

        const qrCodeCount = await QRCode.countDocuments();
        if (qrCodeCount >= 5) {
            return res.status(400).json({
                success: false,
                message: "Maximum of 5 QR codes allowed"
            });
        }

        const imageUrl = await uploadToCloudinary(req.file, { folder: 'lucky-scratch/qr-codes' });

        const qrCodeData = {
            account_holder_name: account_holder_name || '',
            admin_name: admin_name || '',
            upi_id: upi_id || '',
            description: description || '',
            image_path: imageUrl,
            is_primary: is_primary === 'true' || is_primary === true,
            created_by: adminUsername
        };

        const newQRCode = new QRCode(qrCodeData);
        const savedQRCode = await newQRCode.save();

        res.status(201).json({
            success: true,
            message: "QR code created successfully",
            data: savedQRCode
        });
    } catch (error) {
        console.error("Error creating QR code:", error);
        res.status(500).json({
            success: false,
            message: "Failed to create QR code",
            error: error.message
        });
    }
});

router.put('/:id', isAdminLoggedIn, upload.single('qr_image'), async (req, res) => {
    try {
        const { account_holder_name, admin_name, upi_id, description, is_primary } = req.body;
        const adminUsername = req.user?.username || 'Unknown Admin';
        const qrCodeId = req.params.id;

        const existingQRCode = await QRCode.findById(qrCodeId);
        if (!existingQRCode) {
            return res.status(404).json({
                success: false,
                message: "QR code not found"
            });
        }

        const updateData = {
            account_holder_name: account_holder_name || existingQRCode.account_holder_name,
            admin_name: admin_name || existingQRCode.admin_name,
            upi_id: upi_id || existingQRCode.upi_id,
            description: description || existingQRCode.description,
            is_primary: is_primary === 'true' || is_primary === true,
            updated_by: adminUsername
        };

        if (req.file) {
            const imageUrl = await uploadToCloudinary(req.file, { folder: 'lucky-scratch/qr-codes' });
            updateData.image_path = imageUrl;
        }

        const updatedQRCode = await QRCode.findByIdAndUpdate(
            qrCodeId,
            updateData,
            { new: true, runValidators: true }
        );

        res.status(200).json({
            success: true,
            message: "QR code updated successfully",
            data: updatedQRCode
        });
    } catch (error) {
        console.error("Error updating QR code:", error);
        res.status(500).json({
            success: false,
            message: "Failed to update QR code",
            error: error.message
        });
    }
});

router.patch('/:id/set-primary', isAdminLoggedIn, async (req, res) => {
    try {
        const qrCodeId = req.params.id;
        const adminUsername = req.user?.username || 'Unknown Admin';

        const qrCode = await QRCode.findById(qrCodeId);
        if (!qrCode) {
            return res.status(404).json({
                success: false,
                message: "QR code not found"
            });
        }

        qrCode.is_primary = true;
        qrCode.updated_by = adminUsername;
        await qrCode.save();

        res.status(200).json({
            success: true,
            message: "QR code set as primary successfully",
            data: qrCode
        });
    } catch (error) {
        console.error("Error setting QR code as primary:", error);
        res.status(500).json({
            success: false,
            message: "Failed to set QR code as primary",
            error: error.message
        });
    }
});

router.delete('/:id', isAdminLoggedIn, async (req, res) => {
    try {
        const qrCodeId = req.params.id;

        const qrCode = await QRCode.findById(qrCodeId);
        if (!qrCode) {
            return res.status(404).json({
                success: false,
                message: "QR code not found"
            });
        }

        // Only delete local disk files; Cloudinary URLs are left in the CDN
        if (qrCode.image_path && !qrCode.image_path.startsWith('http')) {
            const imagePath = path.join(process.cwd(), qrCode.image_path);
            fs.unlink(imagePath, (err) => {
                if (err) console.error('Error deleting image file:', err);
            });
        }

        await QRCode.findByIdAndDelete(qrCodeId);

        res.status(200).json({
            success: true,
            message: "QR code deleted successfully"
        });
    } catch (error) {
        console.error("Error deleting QR code:", error);
        res.status(500).json({
            success: false,
            message: "Failed to delete QR code",
            error: error.message
        });
    }
});

router.get('/public/primary', async (req, res) => {
    try {
        const primaryQRCode = await QRCode.getPrimaryQRCode();

        if (!primaryQRCode) {
            return res.status(404).json({
                success: false,
                message: "No primary QR code found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Primary QR code retrieved successfully",
            data: primaryQRCode
        });
    } catch (error) {
        console.error("Error fetching primary QR code:", error);
        res.status(500).json({
            success: false,
            message: "Failed to retrieve primary QR code",
            error: error.message
        });
    }
});

export { router as qrCodeRoute };