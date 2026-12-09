// Package Imports
import mongoose from "mongoose";
const { Schema, Types } = mongoose;

const winningCodeSchema = new Schema({
    gold: { type: [String], default: [] },
    silver: { type: [String], default: [] },
})

// Tournaments Schema
const tournamentsSchema = new Schema({
    name: { type: String, required: true, unique: true, trim: true }, // tournament name
    description: { type: String, trim: true }, // Description of the tournaments
    logo: { type: String },
    tickets_count: { type: Number, default: 0 },
    tickets_sold: { type: Number, default: 0 },
    ticket_price: { type: Number, default: 0 },
    tournament_value: { type: Number, default: 0 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'INACTIVE' },// tournaments status
    products: [{ type: Types.ObjectId, ref: 'Product' }], // Referencing Product collection
    winning_codes: { type: winningCodeSchema, default: () => ({ GOLD: [], SILVER: [] }) }, // Array of winning codes
    tickets: [{ type: Types.ObjectId, ref: 'Ticket' }],
    userInterest: { type: Number, trime: true, default: 0 },
    total_gold_grams: { type: Number, default: 0 },
    total_silver_grams: { type: Number, default: 0 },
},
    {
        timestamps: { created_at: "created_at", updated_at: "updated_at" },
    }
);

// Indexes
tournamentsSchema.index({ name: 1 }, { unique: true });
// Resolve product -> tournament names (admin Products table) without a scan
tournamentsSchema.index({ products: 1 });

// Export Model
export default mongoose.model("Tournament", tournamentsSchema);