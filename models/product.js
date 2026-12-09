// Package Imports
import mongoose from "mongoose";
const { Schema, Types } = mongoose;

// Products Schema
const productsSchema = new Schema({
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, required: true },
    logo: { type: String, required: true },
    weight: { type: Number, default: 0, required: true },
    quantity: { type: Number, default: 0, required: true },
    type: { type: String, enum: ['GOLD', 'SILVER', ''], default: '' },
    tournamentName: { type: String, trim: true, default: '' }
},
    {
        timestamps: { created_at: "created_at", updated_at: "updated_at" },
    }
);

// Indexes
productsSchema.index({ name: 1 }, { unique: true });

// Export Model
export default mongoose.model("Product", productsSchema);