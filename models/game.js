// Package Imports
import mongoose from "mongoose";
const { Schema, Types } = mongoose;

// Game Schema
const gameSchema = new Schema({
    name: { type: String, required: true, unique: true, trim: true }, // Name of the main game
    description: { type: String, required: true, trim: true }, // Main game description
    logo: { type: String }, // URL for the game logo
    category: { type: String, trim: true, required: true, default: "SCRATCH" }, // Category of the game (e.g., Puzzle, Scratch, Spin)
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'INACTIVE' }, // Game status
    tournaments: [{ type: Types.ObjectId, ref: 'Tournament' }],
},
    {
        timestamps: { created_at: "created_at", updated_at: "updated_at" },
    }
);

// Indexes
gameSchema.index({ name: 1 }, { unique: true });
// Resolve tournament -> parent game (admin Tournaments table)
gameSchema.index({ tournaments: 1 });

// Export Model
export default mongoose.model("Game", gameSchema);
