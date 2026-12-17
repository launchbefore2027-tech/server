// Package Imports
import express from "express"
// import multer from "multer";

// Custom imports
// import Game from "../../models/game.js";
import Transaction from '../../models/transaction.js';
import { isAdminLoggedIn } from "./admin.js";
import User from '../../models/user.js';
import { creditDepositToWallet } from '../../utils/depositCredit.js';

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

        let referralEarnings = [];
        let userUpdate;

        if (isVerifying) {
            const verifiedType = updates.type || existingTransaction.type;
            // Credits the wallet (and, for DEPOSIT only, the 3-level referral chain).
            const result = await creditDepositToWallet(
                user,
                verifiedAmount,
                existingTransaction._id,
                verifiedType === 'DEPOSIT'
            );
            userUpdate = result.userUpdate;
            referralEarnings = result.referralEarnings;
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