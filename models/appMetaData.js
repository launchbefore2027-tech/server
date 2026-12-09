// Package Imports
import mongoose from 'mongoose';

// Custom imports
import { validateEmail, validatePhoneNumber, validateObject } from '../utils/usersUtils.js';// Import custom validation functions

// One verified (non-mock) GOLD/SILVER prize win. ticket_id is the dedup key:
// a ticket can only ever be won once, so each real win is recorded exactly once.
const realWinnerSchema = new mongoose.Schema(
    {
        ticket_id: { type: String, required: true },
        tournament_id: { type: String, default: "" },
        tournament_name: { type: String, default: "" },
        user_id: { type: String, required: true },
        user_name: { type: String, default: "" },
        result: { type: String, enum: ['GOLD', 'SILVER'], required: true },
        weight: { type: Number, default: 0 }, // grams
        winning_code: { type: String, default: "" },
        won_at: { type: Date, default: Date.now },
    },
    { _id: false }
);

// appMetaDataSchema
const appMetaDataSchema = new mongoose.Schema(
    {
        _id: {
            type: String,
            unique: true,
            trim: true
        },
        name: {
            type: String,
            trim: true,
        },
        app_logo: {
            type: String,
            trim: true,
            default: ""
        },
        email_id: {
            type: String,
            unique: true,
            trim: true,
            validate: {
                validator: validateEmail,
                message: "Invalid email format",
            },
        },
        mobile_number: {
            type: String,
            unique: true,
            validate: {
                validator: validatePhoneNumber,
                message: "Mobile number must be exactly 10 digits",
            },
        },
        address: {
            type: Object,
            default: {},
            validate: {
                validator: validateObject,
                message: "Address must be a valid object",
            },
        },
        terms_and_conditions: {
            type: String,
            trim: true,
        },
        privacy_policy: {
            type: String,
            trim: true,
        },
        all_rights_reserved: {
            type: String,
            trim: true,
        },
        available_timings: {
            type: String,
            trim: true,
        },
        mock_winners_list: {
            type: [String],
            trim: true,
        },
        // Actual winners across all tournaments, appended on claim (see utils/realWinners.js).
        // Independent of mock_winners_list and never written by the admin settings form.
        real_winners: {
            type: [realWinnerSchema],
            default: [],
        },
        gold_price: {
            type: Number,
            default: 0,
        },
        silver_price: {
            type: Number,
            default: 0,
        },
        goldMainImage: {
            type: String,
            default: "",
            trim: true,
        },
        silverMainImage: {
            type: String,
            default: "",
            trim: true,
        },
        created_by: {
            type: String,
            required: [true, "Created by is required"],
            trim: true,
        },
        updated_by: {
            type: String,
            default: "",
            trim: true,
        },
        enable_msg91: {
            type: Boolean,
            default: false,
        },
    },
    {
        timestamps: { created_at: "created_at", updated_at: "updated_at" },
    }
);

// Export Model
export default mongoose.model("App_meta_data", appMetaDataSchema);
