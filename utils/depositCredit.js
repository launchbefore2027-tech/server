// Package Imports
import User from "../models/user.js";
import ReferralEarning from "../models/referralEarning.js";

// Shared wallet-credit logic for verified DEPOSIT transactions. Previously this
// block was duplicated between the admin transaction verifier and the Android
// SMS receiver endpoint; the SunPay webhook uses it too.
//
// Credits the depositing user's `amount_wallet`, then walks up to three levels
// of referrers (5% / 3% / 2%) crediting each referrer's wallet and recording a
// ReferralEarning per level.
//
// @param {Object} user - depositing user (lean object or doc; needs _id, user_id, referrerId)
// @param {number} amount - verified deposit amount in INR
// @param {ObjectId|string} sourceTransactionId - Transaction/PaymentOrder backing record
// @param {boolean} [processReferrals=true] - false for non-DEPOSIT credits (e.g. REWARD)
// @returns {{ userUpdate: Object|null, referralEarnings: Array }}
export const creditDepositToWallet = async (user, amount, sourceTransactionId, processReferrals = true) => {
    // Atomic wallet increment for the depositor.
    const userUpdate = await User.findOneAndUpdate(
        { user_id: user.user_id },
        { $inc: { amount_wallet: +amount } },
        { new: true }
    );

    const referralEarnings = [];
    if (!processReferrals) {
        return { userUpdate, referralEarnings };
    }

    // Process deposit referral program up to three levels of referrer
    const percentages = [0.05, 0.03, 0.02]; // Level 1: 5%, Level 2: 3%, Level 3: 2%
    let currentReferrerId = user.referrerId;
    const referralChain = [];

    // Build referral chain and create earning records
    for (let level = 0; level < percentages.length; level++) {
        if (!currentReferrerId) break;

        const referrer = await User.findById(currentReferrerId);
        if (!referrer) break;

        referralChain.push(referrer._id);
        const reward = amount * percentages[level];

        // Create ReferralEarning record
        const referralEarning = new ReferralEarning({
            earnerId: referrer._id,
            referredUserId: user._id,
            sourceTransactionId,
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
        for (const earning of referralEarnings) {
            await User.findByIdAndUpdate(
                earning.earnerId,
                { $inc: { amount_wallet: earning.amount } }
            );

            earning.status = 'completed';
            await earning.save();
        }
    }

    return { userUpdate, referralEarnings };
};
