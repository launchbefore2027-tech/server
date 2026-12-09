// // Package Imports
// import mongoose from "mongoose";

// // Claim Schema
// const claimsSchema = new Schema({
//     number: { type: Number, required: false },
//     price: { type: Number, required: false },
//     winning_code: { type: String, default: '' },
//     user: { type: String, default: '' },
//     tournamentId: { type: String },
//     result: { type: String, enum: ['GOLD', 'SILVER', 'GOLD_POINTS', 'SILVER_POINTS', 'AMOUNT_POINTS'] },
//     claim_status: { type: String, enum: ['PENDING', 'CLAIMED', 'APPROVED'], default: 'PENDING' },
//     claim_id: { type: String, default: '' }
// },
//     {
//         timestamps: { created_at: "created_at", updated_at: "updated_at" },
//     }
// );

// // Indexes
// claimsSchema.index({ winning_code: 1, claim_id: 1 }, { unique: true });

// // Export Model
// export default mongoose.model("Claim", claimsSchema);