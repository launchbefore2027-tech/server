// Package Imports
import mongoose from "mongoose";
// import tournament from "./tournament";
const { Schema } = mongoose;

// Tickets Schema
const ticketsSchema = new Schema({
    number: { type: Number, required: false },
    price: { type: Number, required: false },
    logo: { type: String, required: false },
    winning_code: { type: String, default: '' },
    user: { type: String, default: '' },
    result: { type: String, enum: ['GOLD', 'SILVER', 'GOLD_POINTS', 'SILVER_POINTS', 'AMOUNT_POINTS'] },
    gold_points: { type: Number, default: 0 },
    silver_points: { type: Number, default: 0 },
    amount_points: { type: Number, default: 0 },
    tournament_id: { type: String },
    claim_status: { type: String, enum: ['PENDING', 'CLAIMED', 'APPROVED'], default: 'PENDING' },
    claim_id: { type: String, default: '' },
    gold_weight: { type: String },
    silver_weight: { type: String },
},
    {
        timestamps: { created_at: "created_at", updated_at: "updated_at" },
    }
);

// Indexes: only enforce uniqueness for non-empty values
// Empty string defaults would otherwise violate these indexes for unclaimed tickets
ticketsSchema.index({ winning_code: 1 }, { unique: true, partialFilterExpression: { winning_code: { $gt: '' } } });
ticketsSchema.index({ tournament_id: 1, claim_id: 1 }, { unique: true, partialFilterExpression: { claim_id: { $gt: '' } } });
// Query-driven indexes:
// - admin ticket table: filter by tournament, sort by number (+_id tie-breaker);
//   also serves bulk-delete/summary counts and the winners list (tournament_id prefix)
ticketsSchema.index({ tournament_id: 1, number: 1, _id: 1 });
// - admin ticket table without a tournament filter (sort by number)
ticketsSchema.index({ number: 1, _id: 1 });
// - app: buy (tournament + unsold + price) and pending tickets (tournament + owner)
ticketsSchema.index({ tournament_id: 1, user: 1, price: 1 });
// - app: user dashboard (all tickets of one user); admin user-delete dependency check
ticketsSchema.index({ user: 1 });

// Export Model
export default mongoose.model("Ticket", ticketsSchema);