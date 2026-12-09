import mongoose from 'mongoose';

const { Schema } = mongoose;

const referralEarningSchema = new Schema({
  earnerId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  referredUserId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  sourceTransactionId: {
    type: Schema.Types.ObjectId,
    ref: 'Transaction',
    required: true
  },
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  level: {
    type: Number,
    required: true,
    min: 1,
    max: 3
  },
  percentage: {
    type: Number,
    required: true,
    min: 0,
    max: 1
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed'],
    default: 'pending'
  },
  earnedAt: {
    type: Date,
    default: Date.now
  },
  referralChain: [{
    type: Schema.Types.ObjectId,
    ref: 'User'
  }]
}, {
  timestamps: true
});

// Indexes for better query performance
referralEarningSchema.index({ earnerId: 1, earnedAt: -1 });
referralEarningSchema.index({ referredUserId: 1 });
referralEarningSchema.index({ sourceTransactionId: 1 });
referralEarningSchema.index({ status: 1 });

const ReferralEarning = mongoose.model('ReferralEarning', referralEarningSchema);

export default ReferralEarning;
