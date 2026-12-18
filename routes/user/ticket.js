// Package Imports
import express from "express"

// Custom imports
import Tournament from '../../models/tournament.js';
import Ticket from '../../models/ticket.js';
import User from '../../models/user.js';
import { authenticateToken } from '../../utils/usersUtils.js';
import { sendEmail } from '../../utils/email/emailService.js';
import { emailTemplates } from '../../utils/email/emailTemplates.js';
import { recordRealWinner } from '../../utils/realWinners.js';
// import Claim from '../../models/claim.js';
import mongoose from 'mongoose';

const router = express.Router();

// The app sends its public `user_id` in the body, but the JWT carries the Mongo
// `_id`. Resolve and compare them so a logged-in user can never spend, claim or
// read tickets for ANOTHER user's account (IDOR). Returns the user or null.
const resolveCallerUser = async (req, user_id) => {
    if (!user_id || typeof user_id !== "string" || !req.user?.id) return null;
    const owner = await User.findOne({ user_id }, null, { lean: true });
    if (!owner || String(owner._id) !== String(req.user.id)) return null;
    return owner;
};

// Ticket states after which a claim must never credit the wallet again
const CLAIMED_STATUSES = ["CLAIMED", "APPROVED"];
// Upper bound for one purchase (the app offers at most 20)
const MAX_TICKETS_PER_PURCHASE = 50;

router.post("/buy", authenticateToken, async (req, res) => {
    try {
        const { ticketCount, user_id, tournamentId, ticketPrice: clientTicketPrice } = req.body;

        // Input validation
        if (!ticketCount || !user_id || !tournamentId || !clientTicketPrice) {
            return res.status(400).json({ success: false, message: "Missing required fields." });
        }

        if (ticketCount <= 0 || !Number.isInteger(ticketCount) || ticketCount > MAX_TICKETS_PER_PURCHASE) {
            return res.status(400).json({ success: false, message: "Invalid ticket count." });
        }

        // Fetch the caller's own user record (403 if user_id is not theirs)
        const user = await resolveCallerUser(req, user_id);
        if (!user) {
            return res.status(403).json({ success: false, message: "You can only buy tickets for your own account." });
        }

        if (!mongoose.Types.ObjectId.isValid(tournamentId)) {
            return res.status(400).json({ success: false, message: "Invalid tournament." });
        }
        const tournament = await Tournament.findById(tournamentId, "status ticket_price").lean();
        if (!tournament) {
            return res.status(404).json({ success: false, message: "Tournament not found." });
        }
        if (tournament.status !== "ACTIVE") {
            return res.status(400).json({ success: false, message: "This tournament is closed." });
        }

        // The price charged is the tournament's, never the client's. The client's
        // price is only used to make sure the player saw the price they pay.
        const ticketPrice = tournament.ticket_price;
        if (!(ticketPrice > 0)) {
            return res.status(400).json({ success: false, message: "Tickets are not on sale for this tournament." });
        }
        if (Number(clientTicketPrice) !== ticketPrice) {
            return res.status(409).json({
                success: false,
                code: "PRICE_CHANGED",
                message: `The ticket price is now ₹${ticketPrice}. Please review and try again.`
            });
        }

        const totalTicketCost = ticketCount * ticketPrice;

        // Check if user has enough balance
        if (user.amount_wallet < totalTicketCost) {
            return res.status(400).json({ success: false, message: "Insufficient wallet balance." });
        }

        const availableCount = await Ticket.countDocuments({
            user: "",
            tournament_id: tournamentId,
            price: ticketPrice
        });

        if (availableCount < ticketCount) {
            return res.status(400).json({ success: false, message: "Not enough tickets available." });
        }

        // Find available tickets
        const availableTickets = await Ticket.find({
            user: "",
            tournament_id: tournamentId,
            price: ticketPrice
        }).limit(ticketCount).lean();

        const ticketIds = availableTickets.map(ticket => ticket._id);

        // Use findOneAndUpdate with optimistic concurrency control
        const ticketResult = await Ticket.updateMany(
            {
                _id: { $in: ticketIds },
                user: "" // This ensures we only update tickets that are still available
            },
            { $set: { user: user_id, claim_status: "PURCHASED" } }
        );

        // Undo this request's allocation. Only tickets this request just assigned
        // (still PURCHASED, never scratched) are released, back to their unsold state.
        const releaseTickets = () => Ticket.updateMany(
            { _id: { $in: ticketIds }, user: user_id, claim_status: "PURCHASED" },
            { $set: { user: "", claim_status: "PENDING" } }
        );

        // A concurrent buyer took some of these tickets. Release the ones this request
        // did get — otherwise they stay assigned to the player without being paid for.
        if (ticketResult.modifiedCount !== ticketCount) {
            await releaseTickets();
            return res.status(409).json({
                success: false,
                message: "Could not secure all requested tickets. Please try again."
            });
        }

        // Update user's wallet - use findOneAndUpdate to ensure atomicity
        const userUpdate = await User.findOneAndUpdate(
            { user_id, amount_wallet: { $gte: totalTicketCost } },
            { $inc: { amount_wallet: -totalTicketCost } },
            { new: true }
        );

        // If user update failed (maybe concurrent operation reduced balance), rollback ticket allocation
        if (!userUpdate) {
            await releaseTickets();
            return res.status(409).json({
                success: false,
                message: "Wallet update failed. Please try again."
            });
        }

        // Recount after the sale so concurrent purchases can't overwrite each other's total
        const soldCount = await Ticket.countDocuments({
            user: { $ne: "" },
            tournament_id: tournamentId,
            price: ticketPrice
        });
        const tournamentUpdate = await Tournament.findByIdAndUpdate(
            tournamentId,
            { $set: { tickets_sold: soldCount } },
            { new: true }
        );

        if (!tournamentUpdate) {
            // This is non-critical, we might just log it
            console.warn(`Failed to update tournament ${tournamentId} ticket count, but tickets were purchased`);
        }

        // Find purchased tickets for response
        const purchasedTickets = await Ticket.find(
            { _id: { $in: ticketIds } },
            null,
            { lean: true }
        );

        // Set appropriate cache headers
        res.set('Cache-Control', 'no-store');

        return res.status(200).json({
            success: true,
            message: `${ticketCount} tickets purchased successfully.`,
            data: purchasedTickets
        });

    } catch (error) {
        console.error("Error purchasing tickets:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error.",
            error: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
});


router.post('/claim', authenticateToken, async (req, res) => {
    try {
        const { ticketId, user_id } = req.body;
        // const userId = req.user.user_id;

        // Input validation
        if (!ticketId) {
            return res.status(400).json({ success: false, message: "Ticket ID is required" });
        }

        if (!mongoose.Types.ObjectId.isValid(ticketId)) {
            return res.status(400).json({ success: false, message: "Invalid ticket ID format" });
        }

        if (!(await resolveCallerUser(req, user_id))) {
            return res.status(403).json({ success: false, message: "You are not authorized to claim this ticket" });
        }

        // Generate a unique claim ID
        const claimId = new mongoose.Types.ObjectId().toString();

        // Atomic claim: only an unclaimed ticket owned by this user matches, so exactly one
        // request (even among concurrent ones) can flip it to CLAIMED and credit the wallet
        const updatedTicket = await Ticket.findOneAndUpdate(
            {
                _id: ticketId,
                user: user_id,
                claim_status: { $nin: CLAIMED_STATUSES } // Make sure ticket isn't already claimed
            },
            {
                $set: {
                    claim_status: "CLAIMED",
                    claim_id: claimId,
                    claimed_at: new Date()
                }
            },
            {
                new: true,        // Return the updated document
                runValidators: true // Run schema validators
            }
        );

        // Check if the update was successful
        if (!updatedTicket) {
            // Find the ticket to determine the specific error message
            const existingTicket = await Ticket.findById(ticketId).lean();

            if (!existingTicket) {
                return res.status(404).json({ success: false, message: "Ticket not found" });
            }

            if (existingTicket.user !== user_id) {
                return res.status(403).json({ success: false, message: "You are not authorized to claim this ticket" });
            }

            // Repeat claim (double tap, retry after a lost response): nothing is credited again.
            // Answer like the original claim so the app treats the ticket as done instead of erroring.
            if (CLAIMED_STATUSES.includes(existingTicket.claim_status)) {
                res.set('Cache-Control', 'no-store');
                res.set('Pragma', 'no-cache');
                return res.status(200).json({
                    success: true,
                    message: "Ticket has already been claimed",
                    alreadyClaimed: true,
                    data: {
                        _id: existingTicket._id,
                        claim_id: existingTicket.claim_id,
                        claim_status: existingTicket.claim_status,
                        claimed_at: existingTicket.claimed_at
                    }
                });
            }

            return res.status(409).json({ success: false, message: "Ticket could not be claimed. Please try again." });
        }

        // Only the request that actually claimed the ticket reaches here, so points are credited once
        const result = updatedTicket.result || '';
        if (result.includes('GOLD_POINTS') || result.includes('SILVER_POINTS') || result.includes('AMOUNT_POINTS')) {
            // Update user wallet in a single query
            const updatedUser = await User.findOneAndUpdate(
                { user_id: user_id },
                {
                    $inc: {
                        amount_wallet: updatedTicket?.amount_points || 0,
                        gold_wallet: updatedTicket?.gold_points || 0,
                        silver_wallet: updatedTicket?.silver_points || 0
                    }
                },
                { new: true } // Returns updated document
            );

            try {
                const prizeDetails = {
                    amount: updatedTicket?.amount_points || 0,
                    gold: updatedTicket?.gold_points || 0,
                    silver: updatedTicket?.silver_points || 0
                };
                const totalPrize = Object.values(prizeDetails).reduce((a, b) => a + b, 0);

                const claimEmail = emailTemplates.ticketClaim(
                    updatedUser.user_name,
                    {
                        id: ticketId,
                        result: updatedTicket.result
                    },
                    totalPrize
                );
                await sendEmail(updatedUser.email_id, claimEmail.subject, claimEmail.html);
            } catch (emailError) {
                console.error('Failed to send claim confirmation email:', emailError);
            }
        }

        // Real GOLD/SILVER prize: append to app_metadata.real_winners (idempotent per ticket,
        // mock prize tickets are skipped, never throws)
        await recordRealWinner(updatedTicket, { wonAt: updatedTicket.claimed_at });

        // Set appropriate cache headers for security
        res.set('Cache-Control', 'no-store');
        res.set('Pragma', 'no-cache');

        return res.status(201).json({
            success: true,
            message: "Ticket Claimed Successfully",
            data: {
                _id: updatedTicket._id,
                claim_id: updatedTicket.claim_id,
                claim_status: updatedTicket.claim_status,
                claimed_at: updatedTicket.claimed_at
            }
        });

    } catch (err) {
        console.error("Error claiming ticket:", err);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: process.env.NODE_ENV === 'development' ? err.message : undefined
        });
    }
});



// Route to get all tickets user has purchased across tornaments
router.post('/user-dashboard', authenticateToken, async (req, res) => {
    const { user_id } = req.body;
    
    // Validate user_id
    if (!user_id) {
        return res.status(400).json({ 
            success: false, 
            message: 'user_id is required in request body' 
        });
    }

    try {
        if (!(await resolveCallerUser(req, user_id))) {
            return res.status(403).json({ success: false, message: 'Forbidden: you can only access your own tickets' });
        }
        const tickets = await Ticket.find({ user: user_id });
        res.status(200).json({
            success: true,
            message: 'Tickets fetched successfully',
            data: tickets,
        });
    } catch (err) {
        console.error('Error fetching user dashboard tickets:', err);
        res.status(500).json({ 
            success: false, 
            message: 'Failed to fetch tickets. Please try again.' 
        });
    }
});

// Winners shown on the tournament screen. Logged-in users only, and only the
// fields the app renders (no winning codes, prices or point values).
router.get('/winners-list/:tournamentId', authenticateToken, async (req, res) => {
    try {
        const { tournamentId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(tournamentId)) {
            return res.status(400).json({ success: false, message: "A valid tournament ID is required" });
        }
        const winnersList = await Ticket.find(
            {
                tournament_id: tournamentId,
                winning_code: { $nin: ["", null] },
                user: { $nin: ["", null] }
            },
            "_id user result gold_weight silver_weight"
        ).lean();
        res.status(200).json({ success: true, message: "Winners List fetched Successfully", data: winnersList });
    }
    catch (err) {
        console.error("Error fetching winners list:", err);
        res.status(500).json({ success: false, message: "Failed to fetch winners list" });
    }
});

// Pending (PURCHASED, not yet scratched) tickets of the LOGGED-IN user.
// The owner is always taken from the verified token; the optional :userId in the
// URL (kept for the existing app) must be the caller's own user_id or the
// request is rejected, so one user can never read another user's tickets.
const getPendingTickets = async (req, res) => {
    try {
        const { tournamentId, userId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(tournamentId)) {
            return res.status(400).json({ success: false, message: "A valid tournament ID is required" });
        }

        const caller = mongoose.Types.ObjectId.isValid(req.user?.id)
            ? await User.findById(req.user.id, "user_id").lean()
            : null;
        if (!caller?.user_id) {
            return res.status(401).json({ success: false, message: "Authentication required" });
        }
        if (userId !== undefined && userId !== caller.user_id) {
            return res.status(403).json({ success: false, message: "Forbidden: you can only access your own tickets" });
        }

        const pendingTickets = await Ticket.find({
            tournament_id: tournamentId,
            user: caller.user_id,
            claim_status: "PURCHASED"
        }).lean();

        res.set('Cache-Control', 'no-store');
        res.json({
            success: true,
            data: { pendingTickets }
        });
    } catch (error) {
        console.error("Error fetching pending tickets:", error);
        res.status(500).json({ success: false, message: "Error fetching tickets" });
    }
};
router.get("/get-pending-tickets/:tournamentId", authenticateToken, getPendingTickets);
router.get("/get-pending-tickets/:tournamentId/:userId", authenticateToken, getPendingTickets);

// router.get("/ticket-predection/:tournamentId", async (req, res) => {
//     try {
//         const { tournamentId } = req.params;

//         if (!tournamentId) {
//             return res.status(400).json({ success: false, message: "Tournament ID is required" });
//         }

//         const totalTickets = await Ticket.find({
//             tournament_id: tournamentId
//         }).limit(50);

//         res.json({
//             data: {
//                 purchased: purchasedTickets,
//                 unpurchased: unpurchasedTickets,
//                 totalTickets: totalTickets
//             }
//         });
//     } catch (error) {
//         console.error(error);
//         res.status(500).json({ message: "Error fetching tickets" });
//     }
// });

// backend
// router.get("/ticket-predection/:tournamentId", async (req, res) => {
//     try {
//         const { tournamentId } = req.params;
//         const { page = 1, limit = 50 } = req.query; // defaults

//         if (!tournamentId) {
//             return res.status(400).json({ success: false, message: "Tournament ID is required" });
//         }

//         const skip = (page - 1) * limit;

//         const totalTickets = await Ticket.find({ tournament_id: tournamentId })
//             .sort({ _id: 1 }) // ensure consistent ordering
//             .skip(skip)
//             .limit(Number(limit));

//         const totalCount = await Ticket.countDocuments({ tournament_id: tournamentId });

//         res.json({
//             success: true,
//             data: {
//                 tickets: totalTickets,
//                 totalCount,
//                 page: Number(page),
//                 totalPages: Math.ceil(totalCount / limit)
//             }
//         });
//     } catch (error) {
//         console.error(error);
//         res.status(500).json({ message: "Error fetching tickets" });
//     }
// });



export { router as userTicketRoute };