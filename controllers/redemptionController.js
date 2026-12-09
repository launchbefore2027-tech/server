import User from '../models/user.js';
import Redemption from '../models/redemption.js';
import mongoose from 'mongoose';
import { sendEmail } from '../utils/email/emailService.js';
import { emailTemplates } from '../utils/email/emailTemplates.js';
import { isValidObjectId, escapeRegex, parsePagination, parseSearch, buildPaginationMeta } from '../utils/adminHelpers.js';

const MIN_GOLD_AMOUNT = 1000;  // Minimum 1000 milli gram for gold
const MIN_SILVER_AMOUNT = 5000; // Minimum 5000 milli grams for silver
const METAL_TYPES = ['gold', 'silver'];
const REQUIRED_ADDRESS_FIELDS = ['street', 'area', 'city', 'state'];

// The delivery address always comes from the user's saved profile, read fresh from
// the database at claim time. The app used to send its in-memory copy of the
// profile, which went stale after a profile edit and made valid claims fail
// ("Complete delivery address ... is required") or ship to an old address.
const profileDeliveryAddress = (address) => {
    const picked = {};
    for (const field of [...REQUIRED_ADDRESS_FIELDS, 'country']) {
        const value = address?.[field];
        if (typeof value === 'string' && value.trim()) picked[field] = value.trim();
    }
    const complete = REQUIRED_ADDRESS_FIELDS.every(field => picked[field]);
    return complete ? picked : null;
};

export const createRedemption = async (req, res) => {
    try {
        // `delivery_address` in the body is accepted for older app builds but ignored.
        const { user_id, metal_type, amount } = req.body;

        // Input validation
        if (!user_id || !metal_type || !amount) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields"
            });
        }

        if (!METAL_TYPES.includes(metal_type)) {
            return res.status(400).json({
                success: false,
                message: "Invalid metal type"
            });
        }

        if (metal_type === 'gold' && amount < MIN_GOLD_AMOUNT) {
            return res.status(400).json({
                success: false,
                message: `Minimum gold redemption amount is ${MIN_GOLD_AMOUNT}mg`
            });
        }

        if (metal_type === 'silver' && amount < MIN_SILVER_AMOUNT) {
            return res.status(400).json({
                success: false,
                message: `Minimum silver redemption amount is ${MIN_SILVER_AMOUNT}mg`
            });
        }

        if (!Number.isInteger(amount)) {
            return res.status(400).json({
                success: false,
                message: "Amount must be a whole number"
            });
        }

        if (!isValidObjectId(user_id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user id"
            });
        }

        const user = await User.findById(user_id, 'user_id user_name email_id verified address gold_wallet silver_wallet').lean();
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // Require a verified profile for claiming
        if (!user.verified) {
            return res.status(403).json({
                success: false,
                message: "Profile verification is required to claim"
            });
        }

        const delivery_address = profileDeliveryAddress(user.address);
        if (!delivery_address) {
            return res.status(400).json({
                success: false,
                code: "ADDRESS_INCOMPLETE",
                message: "Please add your complete delivery address (street, area, city, state) in your profile before claiming"
            });
        }

        const walletField = metal_type === 'gold' ? 'gold_wallet' : 'silver_wallet';

        // Step 1: Debit atomically. The balance condition and the decrement are one
        // operation, so concurrent or replayed requests can never redeem the same
        // balance twice (the old read-modify-save allowed exactly that).
        const debited = await User.findOneAndUpdate(
            { _id: user_id, [walletField]: { $gte: amount } },
            { $inc: { [walletField]: -amount } },
            { new: true, projection: { _id: 1 } }
        );
        if (!debited) {
            return res.status(400).json({
                success: false,
                message: "Insufficient balance"
            });
        }

        // Step 2: Create the redemption record; refund the debit if that fails
        let savedRedemption;
        try {
            savedRedemption = await Redemption.create({
                user_id,
                metal_type,
                amount,
                delivery_address,
                status: 'pending',
                user_snapshot: { user_id: user.user_id, user_name: user.user_name, email_id: user.email_id },
                created_by: user_id,
                updated_by: user_id
            });
        } catch (createError) {
            await User.updateOne({ _id: user_id }, { $inc: { [walletField]: amount } });
            console.error("[redemption] create failed, wallet refunded:", createError);
            return res.status(500).json({
                success: false,
                message: "Failed to create redemption. Your balance was not charged."
            });
        }

        try {
            const redemptionEmail = emailTemplates.redemptionConfirmation(
                user.user_name,
                metal_type,
                amount,
                delivery_address
            );
            await sendEmail(user.email_id, redemptionEmail.subject, redemptionEmail.html);
        } catch (emailError) {
            console.error('Failed to send redemption email:', emailError);
        }

        return res.status(201).json({
            success: true,
            message: "Redemption request created successfully",
            data: savedRedemption
        });

    } catch (error) {
        console.error("[redemption] create failed:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
}

export const getUserRedemptions = async (req, res) => {
    try {
        const { user_id } = req.params;
        const redemptions = await Redemption.find({ user_id })
            .sort({ created_at: -1 })
            .lean();

        return res.status(200).json({
            success: true,
            data: redemptions
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

export const getRedemptionDetails = async (req, res) => {
    try {
        const { redemption_id } = req.params;
        if (!isValidObjectId(redemption_id)) {
            return res.status(400).json({ success: false, message: "Invalid redemption id" });
        }
        const redemption = await Redemption.findById(redemption_id).lean();

        // Users may only read their own redemptions (IDOR guard). Not-found and
        // not-yours answer the same way so ids cannot be probed.
        const isOwner = redemption && req.user?.id && String(redemption.user_id) === String(req.user.id);
        if (!redemption || (!isOwner && req.user?.isAdmin !== true)) {
            return res.status(404).json({
                success: false,
                message: "Redemption not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: redemption
        });

    } catch (error) {
        console.error("[redemption] get details failed:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// Admin Functions

// Resolve the submitting user of each claim.
// `user_id` normally stores the user's Mongo _id as a string (the app sends
// userInfo._id). Two indexed lookups are used — by _id and, for tolerance, by the
// public app user_id — instead of one $expr/$or lookup that cannot use indexes.
// If the user no longer exists, the snapshot captured at claim creation (newer
// claims only) is used so the claim stays identifiable.
//   user_status: 'found' | 'deleted' (valid id, user removed) | 'invalid' (malformed reference)
const userLookupStages = (withAddress = false) => [
    {
        $addFields: {
            userObjectId: { $convert: { input: "$user_id", to: "objectId", onError: null, onNull: null } }
        }
    },
    {
        $lookup: {
            from: 'users',
            localField: 'userObjectId',
            foreignField: '_id',
            as: 'byObjectId'
        }
    },
    {
        $lookup: {
            from: 'users',
            localField: 'user_id',
            foreignField: 'user_id',
            as: 'byAppId'
        }
    },
    {
        $addFields: {
            resolvedUser: { $ifNull: [{ $arrayElemAt: ['$byObjectId', 0] }, { $arrayElemAt: ['$byAppId', 0] }] }
        }
    },
    {
        $addFields: {
            user_found: { $cond: [{ $ifNull: ['$resolvedUser._id', false] }, true, false] },
            user_status: {
                $cond: [
                    { $ifNull: ['$resolvedUser._id', false] },
                    'found',
                    { $cond: [{ $eq: ['$userObjectId', null] }, 'invalid', 'deleted'] }
                ]
            },
            user_details: {
                $cond: [
                    { $ifNull: ['$resolvedUser._id', false] },
                    {
                        // Only these fields leave the server (never OTP, KYC, cart or wallets).
                        _id: '$resolvedUser._id',
                        user_id: '$resolvedUser.user_id',
                        user_name: '$resolvedUser.user_name',
                        email_id: '$resolvedUser.email_id',
                        mobile_number: '$resolvedUser.mobile_number',
                        // `phone` kept for backward compatibility with older panel builds.
                        phone: '$resolvedUser.mobile_number',
                        ...(withAddress ? { address: '$resolvedUser.address' } : {}),
                        source: 'user'
                    },
                    {
                        $cond: [
                            { $ifNull: ['$user_snapshot.user_name', false] },
                            {
                                user_id: '$user_snapshot.user_id',
                                user_name: '$user_snapshot.user_name',
                                email_id: '$user_snapshot.email_id',
                                source: 'snapshot'
                            },
                            null
                        ]
                    }
                ]
            }
        }
    },
    { $project: { byObjectId: 0, byAppId: 0, resolvedUser: 0, userObjectId: 0, user_snapshot: 0 } }
];

const CLAIM_STATUSES = ['pending', 'processing', 'completed', 'cancelled', 'failed'];
const CLAIM_SORT_FIELDS = { created_at: 'created_at', amount: 'amount', status: 'status', metal_type: 'metal_type' };

// GET /api/admin/redemptions
// Without `page`: every claim (original contract). With `page`: server-side
// pagination with ?status=&metal_type=&search=&sortBy=&sortDir=. Search covers the
// claim id, tracking id and the submitter's name / email / app user id.
export const getAllRedemptions = async (req, res) => {
    try {
        const match = {};
        if (CLAIM_STATUSES.includes(req.query.status)) match.status = req.query.status;
        if (['gold', 'silver'].includes(req.query.metal_type)) match.metal_type = req.query.metal_type;

        const sortField = CLAIM_SORT_FIELDS[req.query.sortBy] || 'created_at';
        const sort = { [sortField]: req.query.sortDir === 'asc' ? 1 : -1, _id: req.query.sortDir === 'asc' ? 1 : -1 };

        const pipeline = [{ $match: match }, ...userLookupStages()];

        const search = parseSearch(req.query.search);
        if (search) {
            const rx = new RegExp(escapeRegex(search), 'i');
            pipeline.push({
                $match: {
                    $or: [
                        { 'user_details.user_name': rx },
                        { 'user_details.email_id': rx },
                        { 'user_details.user_id': rx },
                        { user_id: rx },
                        { tracking_id: rx },
                        ...(isValidObjectId(search) ? [{ _id: new mongoose.Types.ObjectId(search) }] : []),
                    ]
                }
            });
        }

        if (req.query.page === undefined) {
            const redemptions = await Redemption.aggregate([...pipeline, { $sort: sort }]);
            return res.status(200).json({ success: true, data: redemptions, totalCount: redemptions.length });
        }

        const p = parsePagination(req.query);
        // Without a search the user lookups only need to run for the current page.
        const paged = search
            ? [...pipeline, { $sort: sort }, { $facet: { data: [{ $skip: p.skip }, { $limit: p.limit }], total: [{ $count: 'n' }] } }]
            : [
                { $match: match },
                { $sort: sort },
                {
                    $facet: {
                        data: [{ $skip: p.skip }, { $limit: p.limit }, ...userLookupStages()],
                        total: [{ $count: 'n' }]
                    }
                }
            ];
        const [result] = await Redemption.aggregate(paged);
        const total = result?.total?.[0]?.n ?? 0;
        return res.status(200).json({
            success: true,
            data: result?.data ?? [],
            totalCount: total,
            pagination: buildPaginationMeta(p, total)
        });

    } catch (error) {
        console.error("[redemption] list failed:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

const VALID_STATUSES = ['pending', 'processing', 'completed', 'cancelled', 'failed'];
const REFUND_STATUSES = ['cancelled', 'failed'];

export const updateRedemptionStatus = async (req, res) => {
    try {
        const { redemption_id } = req.params;
        const { status, notes } = req.body || {};

        if (!isValidObjectId(redemption_id)) {
            return res.status(400).json({ success: false, message: "Invalid redemption id" });
        }
        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid status provided"
            });
        }
        if (notes !== undefined && notes !== null && typeof notes !== 'string') {
            return res.status(400).json({ success: false, message: "Notes must be text" });
        }

        const update = {
            status,
            notes: (notes || '').slice(0, 1000),
            // Attribute the change to the authenticated admin, not a client-supplied name.
            updated_by: req.user?.username || 'admin'
        };

        let redemption = null;
        let refunded = false;

        if (REFUND_STATUSES.includes(status)) {
            // Atomic: only the request that moves the claim INTO a refund status
            // matches this filter, so concurrent requests can never refund twice.
            redemption = await Redemption.findOneAndUpdate(
                { _id: redemption_id, status: { $nin: REFUND_STATUSES } },
                update,
                { new: true, runValidators: true }
            );
            refunded = !!redemption;
        }

        if (!redemption) {
            redemption = await Redemption.findByIdAndUpdate(
                redemption_id,
                update,
                { new: true, runValidators: true }
            );
        }

        if (!redemption) {
            return res.status(404).json({
                success: false,
                message: "Redemption not found"
            });
        }

        if (refunded && isValidObjectId(String(redemption.user_id))) {
            const walletField = redemption.metal_type === 'gold' ? 'gold_wallet' : 'silver_wallet';
            await User.updateOne({ _id: redemption.user_id }, { $inc: { [walletField]: redemption.amount } });
        }

        try {
            const user = isValidObjectId(String(redemption.user_id)) ? await User.findById(redemption.user_id) : null;
            if (user) {
                const statusEmail = emailTemplates.redemptionStatusUpdate(
                    user.user_name,
                    redemption.metal_type,
                    redemption.amount,
                    status,
                    notes || ''
                );
                await sendEmail(user.email_id, statusEmail.subject, statusEmail.html);
            }
        } catch (emailError) {
            console.error('Failed to send status update email:', emailError);
        }

        return res.status(200).json({
            success: true,
            message: "Redemption status updated successfully",
            data: redemption
        });

    } catch (error) {
        console.error("[redemption] status update failed:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};


export const addTrackingId = async (req, res) => {
    try {
        const { redemption_id } = req.params;
        const { tracking_id } = req.body || {};

        if (!isValidObjectId(redemption_id)) {
            return res.status(400).json({ success: false, message: "Invalid redemption id" });
        }
        if (typeof tracking_id !== 'string' || !tracking_id.trim()) {
            return res.status(400).json({
                success: false,
                message: "Tracking ID is required"
            });
        }
        if (tracking_id.trim().length > 100) {
            return res.status(400).json({ success: false, message: "Tracking ID is too long" });
        }

        const redemption = await Redemption.findByIdAndUpdate(
            redemption_id,
            {
                tracking_id: tracking_id.trim(),
                updated_by: req.user?.username || 'admin'
            },
            { new: true, runValidators: true }
        );

        if (!redemption) {
            return res.status(404).json({
                success: false,
                message: "Redemption not found"
            });
        }

        try {
            const user = isValidObjectId(String(redemption.user_id)) ? await User.findById(redemption.user_id) : null;
            if (user) {
                const trackingEmail = emailTemplates.trackingIdUpdate(
                    user.user_name,
                    redemption.metal_type,
                    redemption.amount,
                    tracking_id
                );
                await sendEmail(user.email_id, trackingEmail.subject, trackingEmail.html);
            }
        } catch (emailError) {
            console.error('Failed to send tracking email:', emailError);
        }

        return res.status(200).json({
            success: true,
            message: "Tracking ID updated successfully",
            data: redemption
        });

    } catch (error) {
        console.error("[redemption] tracking update failed:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

export const getRedemptionByIdAdmin = async (req, res) => {
    try {
        const { redemption_id } = req.params;
        if (!isValidObjectId(redemption_id)) {
            return res.status(400).json({ success: false, message: "Invalid redemption id" });
        }

        const pipeline = [
            { $match: { _id: new mongoose.Types.ObjectId(redemption_id) } },
            ...userLookupStages(true)
        ];

        const result = await Redemption.aggregate(pipeline);
        const redemption = result[0];

        if (!redemption) {
            return res.status(404).json({
                success: false,
                message: "Redemption not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: redemption
        });

    } catch (error) {
        console.error("[redemption] admin get failed:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};
