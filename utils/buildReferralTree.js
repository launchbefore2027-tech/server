import User from '../models/user.js';

// Recursive downline builder
export const buildDownlines = async (userId, depth = 3) => {
    if (depth === 0) return [];

    const referrals = await User.find({ referrerId: userId });

    const tree = await Promise.all(
        referrals.map(async (user) => ({
            _id: user._id,
            userId: user.user_id,
            username: user.user_name,
            balance: user.amount_wallet,
            email: user.email_id,
            referrals: await buildDownlines(user._id, depth - 1),
        }))
    );

    return tree;
}

// Recursive upline builder (walk upwards)
export const buildUplines = async (userId, depth = 3, chain = []) => {
    if (depth === 0) return null;

    const user = await User.findById(userId);
    if (!user || !user.referrerId) return null;

    const referrer = await User.findById(user.referrerId);
    if (!referrer) return null;

    return {
        _id: referrer._id,
        userId: referrer.user_id,
        username: referrer.user_name,
        balance: referrer.amount_wallet,
        email: referrer.email_id,
        referrer: await buildUplines(referrer._id, depth - 1), // go further up
    };
}