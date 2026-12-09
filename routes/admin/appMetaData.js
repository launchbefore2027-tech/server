// Package Imports
import express from "express";
import multer from "multer";

// Custom imports
import AppMetaData from "../../models/appMetaData.js";
import Transaction from "../../models/transaction.js";
import { isAdminLoggedIn } from "./admin.js";
import { verifyMessageAppKey } from "../../middleware/messageAppAuth.js";
import { uploadToCloudinary } from "../../utils/cloudinaryUpload.js";

// Configure multer for file upload (memory storage, uploaded to Cloudinary)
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

// Configure upload for multiple files
const uploadFields = upload.fields([
    { name: 'upi_qr_code', maxCount: 1 },
    { name: 'goldMainImage', maxCount: 1 },
    { name: 'silverMainImage', maxCount: 1 },
    { name: 'app_logo', maxCount: 1 }
]);

const router = express.Router();

// Update app settings
router.post("/update-app-settings", isAdminLoggedIn, uploadFields, async (req, res) => {
    try {
        const formData = JSON.parse(req.body.data || '{}');
        const {
            name,
            email_id,
            mobile_number,
            winners_list,
            upi_id,
            all_rights_reserved,
            privacy_policy,
            terms_and_conditions,
            // app_logo,
            available_timings,
            address,
            mock_winners_list,
            enable_msg91
        } = formData;

        console.log("Received form data:", formData);

        // Cast req.files to the correct type for multer fields
        const files = req.files || {};

        // Helper to upload a field to Cloudinary
        const uploadField = async (field) => {
            if (files[field] && files[field][0]) {
                return await uploadToCloudinary(files[field][0], { folder: 'lucky-scratch/app-meta' });
            }
            return formData[field];
        };

        // Upload images to Cloudinary; keep existing values if not re-uploaded
        const upi_qr_code = await uploadField('upi_qr_code');
        const goldMainImage = await uploadField('goldMainImage');
        const silverMainImage = await uploadField('silverMainImage');
        const app_logo = await uploadField('app_logo');

        // Define the filter (only one document will be stored)
        const filter = { _id: 'app_metadata' }; // Unique identifier for the metadata document

        // Define the update operation
        const update = {
            $set: {
                name,
                email_id,
                mobile_number,
                winners_list,
                upi_id,
                upi_qr_code,
                all_rights_reserved,
                privacy_policy,
                terms_and_conditions,
                app_logo,
                available_timings,
                address,
                mock_winners_list,
                goldMainImage,
                silverMainImage,
                enable_msg91: enable_msg91 === true || enable_msg91 === 'true'
            }
        };

        // Upsert the document
        const result = await AppMetaData.updateOne(filter, update, { upsert: true });

        if (result.upsertedCount > 0) {
            res.status(201).json({ success: true, message: "Metadata created successfully.", id: result.upsertedId._id });
        } else {
            res.status(200).json({ success: true, message: "Metadata updated successfully." });
        }
    } catch (error) {
        console.error("Error saving app settings:", error);
        res.status(500).json({ success: false, message: "Error saving app settings.", error: error.message });
    }
});

// Need to call this api in android application
// Protected with a shared API key (x-api-key header) — the Android message app
// must send MSG_APP_API_KEY. Prevents anonymous creation of arbitrary transactions.
router.post('/add-transaction-msg', verifyMessageAppKey, async (req, res) => {
    try {
        // Need to Test this API Call 🔴🔴🔴
        const transactionData = req.body;
        const transaction = new Transaction(transactionData);
        const savedTransaction = await transaction.save();
        res.status(201).json({ success: true, message: "Transaction Added Sucessfully", data: savedTransaction });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
});

// Update gold and silver prices
router.post("/update-metal-prices", isAdminLoggedIn, async (req, res) => {
    try {
        const { gold_price, silver_price } = req.body;

        if (typeof gold_price !== 'number' || typeof silver_price !== 'number') {
            return res.status(400).json({
                success: false,
                message: "Gold and silver prices must be numbers"
            });
        }

        const filter = { _id: 'app_metadata' };
        const update = {
            $set: {
                gold_price,
                silver_price
            }
        };

        const result = await AppMetaData.updateOne(filter, update, { upsert: true });

        if (result.upsertedCount > 0) {
            res.status(201).json({
                success: true,
                message: "Metal prices created successfully.",
                id: result.upsertedId._id
            });
        } else {
            res.status(200).json({
                success: true,
                message: "Metal prices updated successfully."
            });
        }
    } catch (error) {
        console.error("Error updating metal prices:", error);
        res.status(500).json({
            success: false,
            message: "Error updating metal prices.",
            error: error.message
        });
    }
});

// Get app metadata (admin access - includes all fields)
router.get("/get-app-metadata", isAdminLoggedIn, async (req, res) => {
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


export { router as appMetaDataRoute };