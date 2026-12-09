import express from 'express';
import mongoose from 'mongoose';
import User from '../../models/user.js';
import ReferralEarning from '../../models/referralEarning.js';
import { isAdminLoggedIn } from './admin.js';

const router = express.Router();

// Get all referral earnings across all users with pagination and filtering
router.get('/all', isAdminLoggedIn, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      sortBy = 'earnedAt', 
      sortOrder = 'desc',
      status,
      level,
      dateFrom,
      dateTo,
      earnerId,
      referredUserId
    } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Build filter query
    const filter = {};
    if (status) filter.status = status;
    if (level) filter.level = parseInt(level);
    if (earnerId) filter.earnerId = earnerId;
    if (referredUserId) filter.referredUserId = referredUserId;
    
    if (dateFrom || dateTo) {
      filter.earnedAt = {};
      if (dateFrom) filter.earnedAt.$gte = new Date(dateFrom);
      if (dateTo) filter.earnedAt.$lte = new Date(dateTo);
    }

    // Build sort object
    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    // Get total count for pagination
    const totalCount = await ReferralEarning.countDocuments(filter);

    // Get earnings with populated fields
    const earnings = await ReferralEarning.find(filter)
      .populate('earnerId', 'user_name user_id email_id phone_number amount_wallet')
      .populate('referredUserId', 'user_name user_id email_id phone_number')
      .populate('sourceTransactionId', 'amount upiReferenceId type status')
      .sort(sort)
      .skip(skip)
      .limit(limitNum);

    // Calculate summary statistics
    const summaryPipeline = [
      { $match: filter },
      {
        $group: {
          _id: null,
          totalEarnings: { $sum: '$amount' },
          completedEarnings: {
            $sum: {
              $cond: [{ $eq: ['$status', 'completed'] }, '$amount', 0]
            }
          },
          pendingEarnings: {
            $sum: {
              $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0]
            }
          },
          level1Count: {
            $sum: { $cond: [{ $eq: ['$level', 1] }, 1, 0] }
          },
          level2Count: {
            $sum: { $cond: [{ $eq: ['$level', 2] }, 1, 0] }
          },
          level3Count: {
            $sum: { $cond: [{ $eq: ['$level', 3] }, 1, 0] }
          }
        }
      }
    ];

    const summaryResult = await ReferralEarning.aggregate(summaryPipeline);
    const summary = summaryResult[0] || {
      totalEarnings: 0,
      completedEarnings: 0,
      pendingEarnings: 0,
      level1Count: 0,
      level2Count: 0,
      level3Count: 0
    };

    res.status(200).json({
      success: true,
      message: 'All referral earnings fetched successfully',
      data: {
        earnings,
        pagination: {
          currentPage: pageNum,
          totalPages: Math.ceil(totalCount / limitNum),
          totalItems: totalCount,
          itemsPerPage: limitNum,
          hasNextPage: pageNum < Math.ceil(totalCount / limitNum),
          hasPrevPage: pageNum > 1
        },
        summary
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

// Get referral earnings summary by user
router.get('/summary-by-user', isAdminLoggedIn, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20,
      minEarnings = 0,
      sortBy = 'totalEarnings',
      sortOrder = 'desc'
    } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    const pipeline = [
      {
        $group: {
          _id: '$earnerId',
          totalEarnings: { $sum: '$amount' },
          completedEarnings: {
            $sum: {
              $cond: [{ $eq: ['$status', 'completed'] }, '$amount', 0]
            }
          },
          pendingEarnings: {
            $sum: {
              $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0]
            }
          },
          totalReferrals: { $addToSet: '$referredUserId' },
          level1Earnings: {
            $sum: {
              $cond: [{ $eq: ['$level', 1] }, '$amount', 0]
            }
          },
          level2Earnings: {
            $sum: {
              $cond: [{ $eq: ['$level', 2] }, '$amount', 0]
            }
          },
          level3Earnings: {
            $sum: {
              $cond: [{ $eq: ['$level', 3] }, '$amount', 0]
            }
          },
          lastEarnedAt: { $max: '$earnedAt' },
          earningsCount: { $sum: 1 }
        }
      },
      {
        $addFields: {
          totalReferrals: { $size: '$totalReferrals' }
        }
      },
      {
        $match: {
          totalEarnings: { $gte: parseFloat(minEarnings) }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user'
        }
      },
      {
        $unwind: '$user'
      },
      {
        $project: {
          _id: 1,
          user: {
            _id: '$user._id',
            user_name: '$user.user_name',
            user_id: '$user.user_id',
            email_id: '$user.email_id',
            phone_number: '$user.phone_number',
            amount_wallet: '$user.amount_wallet'
          },
          totalEarnings: 1,
          completedEarnings: 1,
          pendingEarnings: 1,
          totalReferrals: 1,
          level1Earnings: 1,
          level2Earnings: 1,
          level3Earnings: 1,
          lastEarnedAt: 1,
          earningsCount: 1
        }
      }
    ];

    // Add sorting
    const sortObj = {};
    if (sortBy === 'totalEarnings') {
      sortObj.totalEarnings = sortOrder === 'desc' ? -1 : 1;
    } else if (sortBy === 'user_name') {
      sortObj['user.user_name'] = sortOrder === 'desc' ? -1 : 1;
    } else if (sortBy === 'lastEarnedAt') {
      sortObj.lastEarnedAt = sortOrder === 'desc' ? -1 : 1;
    }

    pipeline.push({ $sort: sortObj });

    // Get total count
    const countPipeline = [...pipeline, { $count: "total" }];
    const totalResult = await ReferralEarning.aggregate(countPipeline);
    const totalCount = totalResult[0]?.total || 0;

    // Add pagination
    pipeline.push({ $skip: skip }, { $limit: limitNum });

    const userSummaries = await ReferralEarning.aggregate(pipeline);

    res.status(200).json({
      success: true,
      message: 'User referral summaries fetched successfully',
      data: {
        userSummaries,
        pagination: {
          currentPage: pageNum,
          totalPages: Math.ceil(totalCount / limitNum),
          totalItems: totalCount,
          itemsPerPage: limitNum,
          hasNextPage: pageNum < Math.ceil(totalCount / limitNum),
          hasPrevPage: pageNum > 1
        }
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

// Get specific user's referral earnings (admin view)
router.get('/user/:userId', isAdminLoggedIn, async (req, res) => {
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
      .populate('referredUserId', 'user_name user_id email_id phone_number')
      .populate('sourceTransactionId', 'amount upiReferenceId type status')
      .sort({ earnedAt: -1 });

    // Calculate totals
    const totalEarnings = earnings.reduce((sum, earning) => sum + earning.amount, 0);
    const completedEarnings = earnings
      .filter(earning => earning.status === 'completed')
      .reduce((sum, earning) => sum + earning.amount, 0);
    const pendingEarnings = earnings
      .filter(earning => earning.status === 'pending')
      .reduce((sum, earning) => sum + earning.amount, 0);

    const levelStats = {
      level1: {
        count: earnings.filter(e => e.level === 1).length,
        earnings: earnings.filter(e => e.level === 1).reduce((sum, e) => sum + e.amount, 0)
      },
      level2: {
        count: earnings.filter(e => e.level === 2).length,
        earnings: earnings.filter(e => e.level === 2).reduce((sum, e) => sum + e.amount, 0)
      },
      level3: {
        count: earnings.filter(e => e.level === 3).length,
        earnings: earnings.filter(e => e.level === 3).reduce((sum, e) => sum + e.amount, 0)
      }
    };

    res.status(200).json({
      success: true,
      message: 'User referral earnings fetched successfully',
      data: {
        user: {
          _id: user._id,
          user_name: user.user_name,
          user_id: user.user_id,
          email_id: user.email_id,
          phone_number: user.phone_number,
          amount_wallet: user.amount_wallet
        },
        totalEarnings,
        completedEarnings,
        pendingEarnings,
        levelStats,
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

// Get overall referral statistics for admin dashboard
router.get('/dashboard-stats', isAdminLoggedIn, async (req, res) => {
  try {
    const pipeline = [
      {
        $group: {
          _id: null,
          totalEarnings: { $sum: '$amount' },
          completedEarnings: {
            $sum: {
              $cond: [{ $eq: ['$status', 'completed'] }, '$amount', 0]
            }
          },
          pendingEarnings: {
            $sum: {
              $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0]
            }
          },
          totalTransactions: { $sum: 1 },
          uniqueEarners: { $addToSet: '$earnerId' },
          uniqueReferreds: { $addToSet: '$referredUserId' },
          level1Earnings: {
            $sum: {
              $cond: [{ $eq: ['$level', 1] }, '$amount', 0]
            }
          },
          level2Earnings: {
            $sum: {
              $cond: [{ $eq: ['$level', 2] }, '$amount', 0]
            }
          },
          level3Earnings: {
            $sum: {
              $cond: [{ $eq: ['$level', 3] }, '$amount', 0]
            }
          }
        }
      },
      {
        $addFields: {
          uniqueEarners: { $size: '$uniqueEarners' },
          uniqueReferreds: { $size: '$uniqueReferreds' }
        }
      }
    ];

    const statsResult = await ReferralEarning.aggregate(pipeline);
    const stats = statsResult[0] || {
      totalEarnings: 0,
      completedEarnings: 0,
      pendingEarnings: 0,
      totalTransactions: 0,
      uniqueEarners: 0,
      uniqueReferreds: 0,
      level1Earnings: 0,
      level2Earnings: 0,
      level3Earnings: 0
    };

    // Get top earners
    const topEarnersPipeline = [
      {
        $group: {
          _id: '$earnerId',
          totalEarnings: { $sum: '$amount' },
          completedEarnings: {
            $sum: {
              $cond: [{ $eq: ['$status', 'completed'] }, '$amount', 0]
            }
          },
          earningsCount: { $sum: 1 }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user'
        }
      },
      {
        $unwind: '$user'
      },
      {
        $sort: { totalEarnings: -1 }
      },
      {
        $limit: 10
      },
      {
        $project: {
          _id: 1,
          user: {
            _id: '$user._id',
            user_name: '$user.user_name',
            user_id: '$user.user_id'
          },
          totalEarnings: 1,
          completedEarnings: 1,
          earningsCount: 1
        }
      }
    ];

    const topEarners = await ReferralEarning.aggregate(topEarnersPipeline);

    res.status(200).json({
      success: true,
      message: 'Dashboard statistics fetched successfully',
      data: {
        ...stats,
        topEarners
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

// Update referral earning status (admin only)
router.patch('/:earningId/status', isAdminLoggedIn, async (req, res) => {
  try {
    const { earningId } = req.params;
    const { status } = req.body;

    if (!['pending', 'completed', 'failed'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status. Must be pending, completed, or failed'
      });
    }

    const earning = await ReferralEarning.findByIdAndUpdate(
      earningId,
      { status },
      { new: true }
    ).populate('earnerId', 'user_name user_id')
     .populate('referredUserId', 'user_name user_id');

    if (!earning) {
      return res.status(404).json({
        success: false,
        message: 'Referral earning not found'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Referral earning status updated successfully',
      data: earning
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: 'Internal Server Error', 
      details: error.message 
    });
  }
});

export { router as adminReferralEarningsRoute };