import express from 'express';
import mongoose from 'mongoose';
import User from '../../models/user.js';
import ReferralEarning from '../../models/referralEarning.js';
import { authenticateToken, authorizeSelf } from '../../utils/usersUtils.js';

const router = express.Router();

// Ownership guard: the :userId in the path must be the authenticated user.
const ownsAccount = authorizeSelf(req => req.params.userId);

// Get all referral earnings for a user
router.get('/:userId', authenticateToken, ownsAccount, async (req, res) => {
  try {
    const { userId } = req.params;

    // Validate user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: 'User not found' 
      });
    }

    // Get all earnings for the user
    const earnings = await ReferralEarning.find({ earnerId: userId })
      .populate('referredUserId', 'user_name user_id email_id')
      .populate('sourceTransactionId', 'amount upiReferenceId')
      .sort({ earnedAt: -1 });

    // Calculate totals
    const totalEarnings = earnings.reduce((sum, earning) => 
      earning.status === 'completed' ? sum + earning.amount : sum, 0
    );

    const directReferralEarnings = earnings
      .filter(earning => earning.level === 1 && earning.status === 'completed')
      .reduce((sum, earning) => sum + earning.amount, 0);

    const indirectReferralEarnings = earnings
      .filter(earning => earning.level > 1 && earning.status === 'completed')
      .reduce((sum, earning) => sum + earning.amount, 0);

    res.status(200).json({
      success: true,
      message: 'Referral earnings fetched successfully',
      data: {
        totalEarnings,
        directReferralEarnings,
        indirectReferralEarnings,
        earnings
      }
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: 'Internal Server Error', 
      details: error.message 
    });
  }
});

// Get earnings from specific referral chain
router.get('/:userId/chain/:referredUserId', authenticateToken, ownsAccount, async (req, res) => {
  try {
    const { userId, referredUserId } = req.params;

    // Validate users exist
    const [user, referredUser] = await Promise.all([
      User.findById(userId),
      User.findById(referredUserId)
    ]);

    if (!user || !referredUser) {
      return res.status(404).json({ 
        success: false, 
        message: 'User not found' 
      });
    }

    // Get earnings from this specific referral chain
    const earnings = await ReferralEarning.find({
      earnerId: userId,
      $or: [
        { referredUserId: referredUserId },
        { referralChain: referredUserId }
      ]
    })
      .populate('referredUserId', 'user_name user_id email_id')
      .populate('sourceTransactionId', 'amount upiReferenceId')
      .sort({ earnedAt: -1 });

    const directEarnings = earnings
      .filter(earning => earning.referredUserId._id.toString() === referredUserId && earning.status === 'completed')
      .reduce((sum, earning) => sum + earning.amount, 0);

    const indirectEarnings = earnings
      .filter(earning => earning.referredUserId._id.toString() !== referredUserId && earning.status === 'completed')
      .map(earning => ({
        fromUser: earning.referredUserId,
        amount: earning.amount,
        level: earning.level,
        date: earning.earnedAt
      }));

    const totalChainEarnings = directEarnings + 
      indirectEarnings.reduce((sum, earning) => sum + earning.amount, 0);

    res.status(200).json({
      success: true,
      message: 'Referral chain earnings fetched successfully',
      data: {
        referredUser: {
          id: referredUser._id,
          name: referredUser.user_name,
          userId: referredUser.user_id
        },
        directEarnings,
        indirectEarnings,
        totalChainEarnings
      }
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: 'Internal Server Error', 
      details: error.message 
    });
  }
});

// Get referral statistics
router.get('/:userId/statistics', authenticateToken, ownsAccount, async (req, res) => {
  try {
    const { userId } = req.params;

    // Validate userId format
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID'
      });
    }

    // Validate user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: 'User not found' 
      });
    }

    // Count referrals from the actual referral graph (up to 3 levels)
    const level1Referrals = await User.find({ referrerId: user._id }).select('_id');
    const level1Ids = level1Referrals.map(u => u._id);
    const level2Referrals = level1Ids.length > 0
      ? await User.find({ referrerId: { $in: level1Ids } }).select('_id')
      : [];
    const level2Ids = level2Referrals.map(u => u._id);
    const level3Referrals = level2Ids.length > 0
      ? await User.find({ referrerId: { $in: level2Ids } }).select('_id')
      : [];

    const referralCounts = {
      level1: level1Referrals.length,
      level2: level2Referrals.length,
      level3: level3Referrals.length
    };

    // Aggregate earnings separately
    const stats = await ReferralEarning.aggregate([
      { $match: { earnerId: new mongoose.Types.ObjectId(userId), status: 'completed' } },
      {
        $group: {
          _id: '$level',
          count: { $sum: 1 },
          totalEarnings: { $sum: '$amount' }
        }
      }
    ]);

    // Get top performing referrals
    const topPerformingReferrals = await ReferralEarning.aggregate([
      { $match: { earnerId: new mongoose.Types.ObjectId(userId), status: 'completed' } },
      {
        $group: {
          _id: '$referredUserId',
          totalGenerated: { $sum: '$amount' },
          transactionCount: { $sum: 1 }
        }
      },
      { $sort: { totalGenerated: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user'
        }
      },
      {
        $project: {
          user: { $arrayElemAt: ['$user', 0] },
          totalGenerated: 1,
          transactionCount: 1
        }
      }
    ]);

    const totalEarnings = stats.reduce((sum, stat) => sum + stat.totalEarnings, 0);

    res.status(200).json({
      success: true,
      message: 'Referral statistics fetched successfully',
      data: {
        totalEarnings,
        referralCounts,
        topPerformingReferrals: topPerformingReferrals.map(ref => ({
          user: {
            id: ref.user._id,
            name: ref.user.user_name,
            userId: ref.user.user_id
          },
          totalGenerated: ref.totalGenerated,
          transactionCount: ref.transactionCount
        }))
      }
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: 'Internal Server Error', 
      details: error.message 
    });
  }
});

export { router as referralEarningsRoute };
