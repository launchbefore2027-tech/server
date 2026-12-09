// Package Imports
import mongoose from "mongoose";
const { Schema } = mongoose;

// FAQ Schema
const faqSchema = new Schema({
    question: { type: String, required: true, trim: true },
    answer: { type: String, required: true, trim: true },
    status: { 
        type: String, 
        enum: ['active', 'inactive'], 
        default: 'active' 
    },
    created_by: { 
        type: Schema.Types.ObjectId, 
        ref: 'Admin',
        required: false
    },
    updated_by: { 
        type: Schema.Types.ObjectId, 
        ref: 'Admin',
        required: false
    }
},
    {
        timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    }
);

// Indexes
faqSchema.index({ status: 1 });
faqSchema.index({ created_at: -1 });

// Export Model
export default mongoose.model("FAQ", faqSchema);
