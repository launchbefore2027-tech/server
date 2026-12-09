import mongoose from "mongoose";

const redemptionSchema = new mongoose.Schema(
    {
        user_id: {
            type: String,
            required: true,
            ref: 'User'
        },
        metal_type: {
            type: String,
            enum: ['gold', 'silver'],
            required: true
        },
        amount: {
            type: Number,
            required: true,
            min: [0, "Amount cannot be negative"]
        },
        status: {
            type: String,
            enum: ['pending', 'processing', 'completed', 'cancelled', 'failed'],
            default: 'pending'
        },
        delivery_address: {
            street: { type: String, required: true },
            area: { type: String, required: true },
            city: { type: String, required: true },
            state: { type: String, required: true },
            country: { type: String }
        },
        // Who submitted the claim, captured at creation so the claim stays
        // identifiable even if the user record is later removed. Contains no
        // sensitive data (no KYC, tokens or OTPs).
        user_snapshot: {
            user_id: { type: String },
            user_name: { type: String },
            email_id: { type: String },
        },
        tracking_id: {
            type: String,
            default: null
        },
        notes: {
            type: String,
            default: ''
        },
        created_by: {
            type: String,
            required: true
        },
        updated_by: {
            type: String,
            required: true
        }
    },
    {
        timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
    }
);

// Indexes for quick lookups
redemptionSchema.index({ user_id: 1, status: 1 });
redemptionSchema.index({ created_at: -1 });
redemptionSchema.index({ status: 1, created_at: -1 });

export default mongoose.model("Redemption", redemptionSchema);
