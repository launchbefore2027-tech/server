import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema({
    account_holder_name: { type: String, trim: true, required: true },
    admin_name: { type: String, trim: true, required: true },
    amount: { type: Number, required: true },
    upi_id: { type: String, trim: true, required: true },
    user_id: { type: String, trim: true, required: true },
    upi_transaction_id: { type: String, unique: true, trim: true, required: true },
    comment: { type: String, trim: true },
    status: { type: String, enum: ['PENDING', 'VERIFIED', 'REJECTED'], default: 'PENDING' },
    type: { type: String, enum: ['DEPOSIT', 'REWARD'], default: 'DEPOSIT' },
},
    {
        timestamps: { created_at: "created_at", updated_at: "updated_at" },
    }
);

// Indexes
transactionSchema.index({ upi_transaction_id: 1 }, { unique: true });
// Dashboard verified-deposit totals/series and admin list sorting
transactionSchema.index({ status: 1, type: 1, createdAt: -1 });
// Admin user-delete dependency check
transactionSchema.index({ user_id: 1 });

// Export Model
export default mongoose.model("Transaction", transactionSchema);

