// Package Imports
import express from "express"
// import multer from "multer";

// Custom imports
// import Game from "../../models/game.js";
import Transaction from '../../models/transaction.js';
import { isAdminLoggedIn } from "./admin.js";
import User from '../../models/user.js';
import ReferralEarning from '../../models/referralEarning.js';

const router = express.Router();


// Route to get all transactions 
router.get('/', isAdminLoggedIn, async (req, res) => {
    try {
        const transactions = await Transaction.find()
            // .populate('products tickets') // Populate referenced fields
            .sort({ createdAt: -1 }); // Sort by latest created

        res.status(200).json({
            success: true,
            message: 'Transaction fetched successfully',
            data: transactions,
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Route to update a transaction
router.put('/:transactionId', isAdminLoggedIn, async (req, res) => {
    try {
        const { transactionId } = req.params;
        const { userId, upiId, amount, upiTransactionId, status, type } = req.body;
        const updates = req.body; // Updates sent in the request body

        // Validate transaction details
        if (!userId || !upiId || !amount || !upiTransactionId) {
            return res
                .status(400)
                .json({ success: false, error: 'Transaction details are required.' });
        }

        if (!transactionId) {
            return res
                .status(404)
                .json({ success: false, message: 'Transaction not found.' });
        }

        // Fetch the existing transaction first to prevent double-crediting
        const existingTransaction = await Transaction.findById(transactionId);
        if (!existingTransaction) {
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }

        // Only credit and process referrals when the transaction is being newly verified
        const isVerifying = updates.status === 'VERIFIED' && existingTransaction.status !== 'VERIFIED';

        // Fetch user from the stored transaction, not the request body
        const user = await User.findOne({ user_id: existingTransaction.user_id }, null, { lean: true });
        if (!user) {
            return res
                .status(404)
                .json({ success: false, message: 'User not found.' });
        }

        // Use the stored transaction amount for credits and rewards
        const verifiedAmount = existingTransaction.amount;

        const referralChain = [];
        const referralEarnings = [];
        let userUpdate;

        if (isVerifying) {
            // Update user's wallet - use findOneAndUpdate to ensure atomicity
            userUpdate = await User.findOneAndUpdate(
                { user_id: user.user_id },
                { $inc: { amount_wallet: +verifiedAmount } },
                { new: true }
            );

            const verifiedType = updates.type || existingTransaction.type;
            if (verifiedType === 'DEPOSIT') {
                // Process deposit and referral program up to three levels of referrer
                const percentages = [0.05, 0.03, 0.02]; // Level 1: 5%, Level 2: 3%, Level 3: 2%
                let currentReferrerId = user.referrerId;

                // Build referral chain and create earning records
                for (let level = 0; level < percentages.length; level++) {
                    if (!currentReferrerId) break;

                    const referrer = await User.findById(currentReferrerId);
                    if (!referrer) break;

                    referralChain.push(referrer._id);
                    const reward = verifiedAmount * percentages[level];

                    // Create ReferralEarning record
                    const referralEarning = new ReferralEarning({
                        earnerId: referrer._id,
                        referredUserId: user._id,
                        sourceTransactionId: transactionId,
                        amount: reward,
                        level: level + 1,
                        percentage: percentages[level],
                        status: 'pending',
                        referralChain: [...referralChain]
                    });

                    referralEarnings.push(referralEarning);
                    currentReferrerId = referrer.referrerId; // Move to the next level up
                }

                // Save all referral earning records
                if (referralEarnings.length > 0) {
                    await ReferralEarning.insertMany(referralEarnings);

                    // Update referrers' wallets and mark earnings as completed
                    for (let i = 0; i < referralEarnings.length; i++) {
                        const earning = referralEarnings[i];

                        await User.findByIdAndUpdate(
                            earning.earnerId,
                            { $inc: { amount_wallet: earning.amount } }
                        );

                        // Mark earning as completed
                        earning.status = 'completed';
                        await earning.save();
                    }
                }
            }
        }

        const updatedTransaction = await Transaction.findByIdAndUpdate(
            transactionId,
            { $set: updates },
            { new: true, runValidators: true }
        );

        // Respond with user data
        res.status(200).json({
            success: true,
            message: 'Transaction verified and referral rewards processed successfully',
            data: {
                user: userUpdate,
                referralEarnings: referralEarnings.length,
                transaction: updatedTransaction,
            }
        });
    } catch (err) {
        if (!res.headersSent) {
            return res
                .status(500)
                .json({
                    success: false,
                    message: 'Internal Server Error',
                    details: err.message,
                });
        }
    }
});

export { router as transactionsRoute };