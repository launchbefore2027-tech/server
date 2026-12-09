// Package Imports
import express from "express"

// Custom imports
import Tournament from '../../models/tournament.js';
import Ticket from '../../models/ticket.js';
// import Claim from '../../models/claim.js';
import { isAdminLoggedIn } from "./admin.js";
import AppMetaData from "../../models/appMetaData.js";
import { MOCK_WINNING_CODE_PREFIX, sumPrizeGrams, weightFromCode } from "../../utils/tournamentPrizes.js";
import {
    isValidObjectId,
    pick,
    escapeRegex,
    parsePagination,
    parseSort,
    parseSearch,
    buildPaginationMeta,
    sendServerError,
} from "../../utils/adminHelpers.js";
import { getTournamentTicketSummary, bulkDeleteTournamentTickets, BulkDeleteError } from "../../utils/ticketBulkDelete.js";
import { bulkDeleteLimiter } from "../../middleware/security.js";

const router = express.Router();

// Utility to split total value into random portions spread across the full range.
// Each ticket gets a random weight and receives its proportional share of the total,
// so values vary from near 0.00 up to roughly 2x the average instead of clustering
// around the same numbers. The sum of all portions always equals the total, keeping
// the allocation within the configured percentage of the tournament value.
// decimals controls the precision of each portion (2 => 0.01 mg steps for gold/silver).
function distributeRandomly(total, count, decimals = 0) {
    const ticketCount = Math.ceil(count);
    if (ticketCount <= 0) return [];

    // Work in integer units (e.g. 0.01 mg) to avoid floating point drift
    const scale = Math.pow(10, decimals);
    const totalUnits = Math.round(total * scale);
    if (totalUnits <= 0) return new Array(ticketCount).fill(0);

    // Random weight per ticket determines its share of the total
    const weights = [];
    let weightSum = 0;
    for (let i = 0; i < ticketCount; i++) {
        const weight = Math.random();
        weights.push(weight);
        weightSum += weight;
    }

    const result = [];
    let remaining = totalUnits;
    for (let i = 0; i < ticketCount; i++) {
        const units = i === ticketCount - 1
            ? remaining // last ticket absorbs rounding leftovers so the total stays exact
            : Math.min(remaining, Math.round((weights[i] / weightSum) * totalUnits));

        result.push(units / scale);
        remaining -= units;
    }

    return result;
}

router.post('/create', isAdminLoggedIn, async (req, res) => {
    try {
        const { tournamentId, tournamentValue, ticketPrice, goldPrizeCount, silverPrizeCount, ticketSuffleRatio, totalAllocatedPointsPercentage, goldAndSilverIncreamentPercentage, mockGoldPrizeCounts, mockSilverPrizeCounts } = req.body; // we have to ignore the gameId when push to tournament array
        console.log(tournamentId, typeof tournamentValue, typeof ticketPrice, typeof goldPrizeCount, typeof silverPrizeCount, typeof ticketSuffleRatio, typeof totalAllocatedPointsPercentage, typeof goldAndSilverIncreamentPercentage);
        if (!isValidObjectId(tournamentId)) {
            return res.status(400).send({ success: false, message: "A valid tournamentId is required" });
        }
        const requiredNumbers = { tournamentValue, ticketPrice, goldPrizeCount, silverPrizeCount, ticketSuffleRatio, totalAllocatedPointsPercentage, goldAndSilverIncreamentPercentage };
        for (const [field, value] of Object.entries(requiredNumbers)) {
            if (value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) < 0) {
                return res.status(400).json({ success: false, message: `${field} must be a non-negative number` });
            }
        }
        if (Number(ticketPrice) <= 0) {
            return res.status(400).json({ success: false, message: 'ticketPrice must be greater than 0' });
        }
        for (const [field, value] of Object.entries({ mockGoldPrizeCounts, mockSilverPrizeCounts })) {
            if (value !== undefined && value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
                return res.status(400).json({ success: false, message: `${field} must be a non-negative number` });
            }
        }
        // Validate up front so nothing is inserted for a missing tournament
        const tournaments = await Tournament.findById(tournamentId, 'winning_codes').lean();
        if (!tournaments) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }

        const metadata = await AppMetaData.findOne({ _id: 'app_metadata' });
        if (!metadata) {
            return res.status(404).json({ success: false, message: 'App metadata not found' });
        }

        const currentGoldPrice = metadata.gold_price;
        const currentSilverPrice = metadata.silver_price;
        const mockWinnersListString = metadata.mock_winners_list?.[0];
        const mockWinnersList = mockWinnersListString?.trim()?.split("\n");
        console.log({ mockWinnersListString, mockWinnersList });
        // goldAndSilverIncreamentPercentage making charge and GST and Inflation
        const finalGoldPrice = Math.ceil((((Number(goldAndSilverIncreamentPercentage) / 100) * currentGoldPrice) + currentGoldPrice) / 10) * 10;
        const finalSilverPrice = Math.ceil((((Number(goldAndSilverIncreamentPercentage) / 100) * currentSilverPrice) + currentSilverPrice) / 10) * 10;

        // This indicates Total ticket for points (Gold, Silver and Amount Points count)
        const totalPointsTickets = (Number(tournamentValue) / Number(ticketPrice));
        console.log(Number(tournamentValue), Number(totalPointsTickets));

        // Total number of Tickets includes Gold and Silver Prizes and GOLD, SILVER, AMOUNT Points
        const totalTickets = totalPointsTickets + Number(goldPrizeCount) + Number(silverPrizeCount);
        console.log(Number(totalTickets), Number(goldPrizeCount), Number(silverPrizeCount));

        // Mock Total tickets count
        const mockTotalTickets = totalPointsTickets + Number(mockGoldPrizeCounts) + Number(mockSilverPrizeCounts) + Number(goldPrizeCount) + Number(silverPrizeCount);
        console.log({ mockTotalTickets })
        // Generate tickets with point values
        let tickets = [];
        // Number of tickets assigned for total gold point tickets 20% of the tickets count exclude Prize Tickets
        const goldPointsTicketsCount = ((20 / 100) * totalPointsTickets);
        // Number of tickets assigned for total silver point tickets 50% of the tickets count exclude Prize Tickets
        const silverPointsTicketsCount = ((50 / 100) * totalPointsTickets);
        // Number of tickets assigned for total amount point tickets 30% of the tickets count exclude Prize Tickets
        const amountPointsTicketsCount = ((30 / 100) * totalPointsTickets);
        console.log({ goldPointsTicketsCount, silverPointsTicketsCount, amountPointsTicketsCount });
        // We have to generate the Gold Prize for every range
        const goldOccurrence = Number(goldPrizeCount) > 0 ? Math.floor(totalTickets / Number(goldPrizeCount)) : 0;
        // We have to generate the Silver Prize for every range
        const silverOccurrence = Number(silverPrizeCount) > 0 ? Math.floor(totalTickets / Number(silverPrizeCount)) : 0;

        // ******************
        // Mock Gold and SIlver prize counts added
        // We have to generate the Gold Prize for every range
        const mockGoldOccurrence = Number(mockGoldPrizeCounts) > 0 ? Math.floor(mockTotalTickets / Number(mockGoldPrizeCounts)) : 0;
        // We have to generate the Silver Prize for every range
        const mockSilverOccurrence = Number(mockSilverPrizeCounts) > 0 ? Math.floor(mockTotalTickets / Number(mockSilverPrizeCounts)) : 0;
        // ******************

        // allocated points amount from the Tournament value
        const allocatedPointsAmount = (Number(totalAllocatedPointsPercentage) / 100) * Number(tournamentValue);

        // allocated gold points amount from allocatedPointsAmount value (20% of allocatedPointsAmount)
        const allocatedGoldPointsAmount = ((20 / 100) * allocatedPointsAmount);

        // allocated silver points amount from allocatedPointsAmount value (50% of allocatedPointsAmount)
        const allocatedSilverPointsAmount = ((50 / 100) * allocatedPointsAmount);

        // allocated amount points amount from allocatedPointsAmount value (30% of allocatedPointsAmount)
        const allocatedAmountPointsAmount = Math.ceil(((30 / 100) * allocatedPointsAmount));

        // Allocated gold points in milli grams
        const allocatedMilliGoldPoints = Math.ceil((allocatedGoldPointsAmount / finalGoldPrice) * 1000);

        // Allocated silver points in milli grams
        const allocatedMilliSilverPoints = Math.ceil((allocatedSilverPointsAmount / finalSilverPrice) * 1000);

        console.log({ allocatedPointsAmount, allocatedGoldPointsAmount, allocatedSilverPointsAmount, allocatedMilliGoldPoints, allocatedMilliSilverPoints })

        // Split each allocation into random values
        // Gold/Silver milligrams use 0.01 mg precision for a wider, more varied range (0.00 mg -> max)
        const goldSplits = distributeRandomly(allocatedMilliGoldPoints, goldPointsTicketsCount, 2);
        const silverSplits = distributeRandomly(allocatedMilliSilverPoints, silverPointsTicketsCount, 2);
        // Amount points stay as whole numbers
        const amountSplits = distributeRandomly(allocatedAmountPointsAmount, amountPointsTicketsCount);

        // Push tickets
        goldSplits.forEach(gold => {
            tickets.push({ result: 'GOLD_POINTS', gold_points: gold, price: Number(ticketPrice) });
        });

        silverSplits.forEach(silver => {
            tickets.push({ result: 'SILVER_POINTS', silver_points: silver, price: Number(ticketPrice) });
        });

        amountSplits.forEach(amount => {
            tickets.push({ result: 'AMOUNT_POINTS', amount_points: amount, price: Number(ticketPrice) });
        });

        // Shuffle tickets
        tickets.sort(() => Math.random() - Number(ticketSuffleRatio));
        console.log({ finalGoldPrice, finalSilverPrice, totalPointsTickets, totalTickets, goldPointsTicketsCount, silverPointsTicketsCount, amountPointsTicketsCount, goldOccurrence, silverOccurrence, });
        console.log({ allocatedPointsAmount, allocatedGoldPointsAmount, allocatedSilverPointsAmount, allocatedAmountPointsAmount, allocatedMilliGoldPoints, allocatedMilliSilverPoints });
        console.log({ goldSplits, silverSplits, amountSplits, mockWinnersList, type: typeof mockWinnersList });
        const goldCodes = tournaments?.winning_codes?.gold || [];
        const silverCodes = tournaments?.winning_codes?.silver || [];
        // Fallback weight (first product's) for mock prizes and prize slots left without a code
        const goldPrizeWeight = weightFromCode(goldCodes[0]);
        const silverPrizeWeight = weightFromCode(silverCodes[0]);
        console.log({ goldOccurrence, silverOccurrence, totalPointsTickets, totalTickets, mockGoldOccurrence, mockSilverOccurrence })
        // Insert gold prize tickets randomly within goldOccurrence ticket limits
        let goldIndex = 0;
        if (goldOccurrence > 0) {
            for (let i = 0; i < totalPointsTickets; i += goldOccurrence) {
                const randomIndex = i + Math.floor(Math.random() * goldOccurrence);
                const code = goldCodes[goldIndex++] || '';
                // Each prize ticket carries the weight of its own product (GOLD_<weight>_...)
                tickets.splice(randomIndex, 0, { result: 'GOLD', winning_code: code, gold_weight: weightFromCode(code) ?? goldPrizeWeight });
            }
        }

        // Insert silver prize tickets randomly within silverOccurrence ticket limits
        let silverIndex = 0;
        if (silverOccurrence > 0) {
            for (let i = 0; i < totalPointsTickets; i += silverOccurrence) {
                const randomIndex = i + Math.floor(Math.random() * silverOccurrence);
                const code = silverCodes[silverIndex++] || '';
                tickets.splice(randomIndex, 0, { result: 'SILVER', winning_code: code, silver_weight: weightFromCode(code) ?? silverPrizeWeight });
            }
        }

        // Insert gold prize tickets randomly within mockGoldOccurrence ticket limits
        let mockGoldIndex = 0;
        if (mockGoldOccurrence > 0) {
            for (let i = 0; i < mockTotalTickets; i += mockGoldOccurrence) {
                const randomIndex = i + Math.floor(Math.random() * mockGoldOccurrence);
                tickets.splice(randomIndex, 0, { result: 'GOLD', winning_code: `${MOCK_WINNING_CODE_PREFIX}Gold_Prize_${tournamentId}_${mockGoldIndex}`, user: mockWinnersList?.[mockGoldIndex], gold_weight: goldPrizeWeight, claim_status: "CLAIMED" });
                mockGoldIndex++;
            }
        }

        // Insert silver prize tickets randomly within silverOccurrence ticket limits
        let mockSilverIndex = 0;
        if (mockSilverOccurrence > 0) {
            for (let i = 0; i < mockTotalTickets; i += mockSilverOccurrence) {
                const randomIndex = i + Math.floor(Math.random() * mockSilverOccurrence);
                tickets.splice(randomIndex, 0, { result: 'SILVER', winning_code: `${MOCK_WINNING_CODE_PREFIX}Silver_Prize_${tournamentId}_${mockSilverIndex}`, user: mockWinnersList?.[mockSilverIndex], silver_weight: silverPrizeWeight, claim_status: "CLAIMED" });
                mockSilverIndex++;
            }
        }

        // Assign ticket numbers and save to database
        const updatedTickets = tickets.map((ticket, index) => ({ ...ticket, number: index + 1, price: Number(ticketPrice), tournament_id: tournamentId }));

        // Bulk insert into MongoDB
        const insertedTickets = await Ticket.insertMany(updatedTickets);

        // Total Gold/Silver Grams => sum of the weights of the GOLD/SILVER prize tickets actually
        // inserted (real + mock). Uses each ticket's own product weight, so mixed-weight prizes
        // (e.g. 1g and 2g coins) and the real number of prize slots generated are reflected.
        const totalGoldGrams = sumPrizeGrams(insertedTickets, 'GOLD', 'gold_weight');
        const totalSilverGrams = sumPrizeGrams(insertedTickets, 'SILVER', 'silver_weight');
        console.log({ totalGoldGrams, totalSilverGrams })
        // Assuming `insertedTickets` is an array of ticket documents
        const ticketIds = insertedTickets.map(ticket => ticket._id);
        const updatedTournament = await Tournament.findByIdAndUpdate(
            tournamentId,
            { $set: { tickets: ticketIds, tickets_count: ticketIds.length, ticket_price: Number(ticketPrice), tournament_value: Number(tournamentValue), total_gold_grams: totalGoldGrams, total_silver_grams: totalSilverGrams } },  // Replaces the entire tickets array
            { new: true, runValidators: true }
        );

        if (!updatedTournament) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }
        res.status(200).json({ success: true, message: "Tickets Created Successfully", data: updatedTournament.tickets });
    } catch (err) {
        sendServerError(res, err, 'Failed to generate tickets', 'generate tickets');
    }
});

// ---------------------------------------------------------------------------
// Ticket listing (server-side pagination / filtering / search / sorting)
// ---------------------------------------------------------------------------
const TICKET_SORT_FIELDS = ['number', 'price', 'result', 'claim_status', 'user', 'amount_points', 'gold_points', 'silver_points', 'createdAt', '_id'];
const TICKET_RESULTS = ['GOLD', 'SILVER', 'GOLD_POINTS', 'SILVER_POINTS', 'AMOUNT_POINTS'];
const TICKET_CLAIM_STATUSES = ['PENDING', 'PURCHASED', 'CLAIMED', 'APPROVED'];

// Resolve a ticket search to matching _ids. Each criterion runs as its own
// query so it can use its own index ({user}, {winning_code}, {number}); a single
// $or + sort + limit made the planner walk the {number} sort index and examine
// every ticket (~160 ms on 20k tickets). Matching is a prefix match on user ids
// and winning codes (as typed / UPPER / lower) and an exact ticket number.
const SEARCH_ID_CAP = 5000;
async function findTicketIdsForSearch(search) {
    const variants = [...new Set([search, search.toUpperCase(), search.toLowerCase()])]
        .map((v) => new RegExp(`^${escapeRegex(v)}`));
    const queries = [
        { user: { $in: variants } },
        // $gt '' lets the planner use the partial {winning_code} index
        { $and: [{ winning_code: { $gt: '' } }, { winning_code: { $in: variants } }] },
    ];
    if (/^\d+$/.test(search)) queries.push({ number: Number(search) });
    const results = await Promise.all(queries.map((q) => Ticket.find(q, '_id').limit(SEARCH_ID_CAP).lean()));
    const ids = new Map();
    for (const rows of results) for (const r of rows) ids.set(String(r._id), r._id);
    return [...ids.values()];
}

// GET /api/admin/ticket
// Without `page` the full list is returned (original contract). With `page`:
//   ?page=1&limit=10&tournamentId=&result=&claimStatus=&sold=true|false
//   &search=<number | user id | winning code>&sortBy=number&sortDir=asc
router.get('/', isAdminLoggedIn, async (req, res) => {
    try {
        if (req.query.page === undefined) {
            const tickets = await Ticket.find().lean();
            return res.status(200).json({ success: true, message: "Tickets Fetched Sucessfully", data: tickets });
        }

        const filter = {};
        if (req.query.tournamentId) {
            if (!isValidObjectId(req.query.tournamentId)) {
                return res.status(400).json({ success: false, message: 'Invalid tournament id' });
            }
            filter.tournament_id = req.query.tournamentId;
        }
        if (TICKET_RESULTS.includes(req.query.result)) filter.result = req.query.result;
        if (TICKET_CLAIM_STATUSES.includes(req.query.claimStatus)) filter.claim_status = req.query.claimStatus;
        if (req.query.sold === 'true') filter.user = { $nin: ['', null], $exists: true };
        else if (req.query.sold === 'false') filter.user = { $in: ['', null] };

        const search = parseSearch(req.query.search);
        if (search) {
            filter._id = { $in: await findTicketIdsForSearch(search) };
        }

        const p = parsePagination(req.query);
        const sort = TICKET_SORT_FIELDS.includes(req.query.sortBy)
            ? parseSort(req.query, TICKET_SORT_FIELDS, 'number')
            : { number: 1, _id: 1 };

        const [tickets, total] = await Promise.all([
            Ticket.find(filter).sort(sort).skip(p.skip).limit(p.limit).lean(),
            Ticket.countDocuments(filter),
        ]);

        // Resolve tournament names for the page with one query.
        const tournamentIds = [...new Set(tickets.map((t) => t.tournament_id).filter((id) => isValidObjectId(id)))];
        const tournaments = tournamentIds.length ? await Tournament.find({ _id: { $in: tournamentIds } }, 'name').lean() : [];
        const names = new Map(tournaments.map((t) => [String(t._id), t.name]));
        const data = tickets.map((t) => ({ ...t, tournament_name: names.get(t.tournament_id) || '' }));

        res.status(200).json({ success: true, message: "Tickets Fetched Sucessfully", data, pagination: buildPaginationMeta(p, total) });
    } catch (error) {
        sendServerError(res, error, 'Failed to fetch tickets', 'list tickets');
    }
});

// GET /api/admin/ticket/tournament/:tournamentId/summary
// Counts shown to the admin before a bulk delete.
router.get('/tournament/:tournamentId/summary', isAdminLoggedIn, async (req, res) => {
    try {
        const { tournamentId } = req.params;
        if (!isValidObjectId(tournamentId)) {
            return res.status(400).json({ success: false, message: 'Invalid tournament id' });
        }
        const tournament = await Tournament.findById(tournamentId, 'name status').lean();
        const summary = await getTournamentTicketSummary(tournamentId);
        if (!tournament && summary.total === 0) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }
        res.status(200).json({
            success: true,
            message: 'Ticket summary fetched',
            data: { tournament: tournament ? { _id: tournament._id, name: tournament.name, status: tournament.status } : null, ...summary },
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch ticket summary', 'ticket summary');
    }
});

// DELETE /api/admin/ticket/tournament/:tournamentId   body: { expectedCount }
// Deletes the selected tournament's unsold + mock tickets. Tickets held by real
// players are always kept (see utils/ticketBulkDelete.js for the safety rules).
router.delete('/tournament/:tournamentId', bulkDeleteLimiter, isAdminLoggedIn, async (req, res) => {
    try {
        const { tournamentId } = req.params;
        if (!isValidObjectId(tournamentId)) {
            return res.status(400).json({ success: false, message: 'Invalid tournament id' });
        }
        const expectedCount = Number(req.body?.expectedCount);
        if (req.body?.expectedCount === undefined || !Number.isInteger(expectedCount) || expectedCount < 0) {
            return res.status(400).json({ success: false, message: 'expectedCount (the confirmed number of tickets) is required' });
        }

        const tournament = await Tournament.findById(tournamentId, 'name').lean();
        if (!tournament && (await Ticket.countDocuments({ tournament_id: tournamentId })) === 0) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }

        const { deletedCount, summary } = await bulkDeleteTournamentTickets(tournamentId, { expectedCount });
        res.status(200).json({
            success: true,
            message: deletedCount
                ? `Deleted ${deletedCount} ticket${deletedCount === 1 ? '' : 's'}${tournament ? ` from ${tournament.name}` : ''}`
                : 'There were no deletable tickets for this tournament',
            data: { deletedCount, tournamentId, summary },
        });
    } catch (err) {
        if (err instanceof BulkDeleteError) {
            return res.status(err.status).json({ success: false, message: err.message, ...(err.extra?.summary ? { data: { summary: err.extra.summary } } : {}) });
        }
        sendServerError(res, err, 'Failed to delete tickets', 'bulk delete tickets');
    }
});

// Get ticket
router.get('/:ticketId', isAdminLoggedIn, async (req, res) => {
    try {
        const { ticketId } = req.params;
        if (!isValidObjectId(ticketId)) {
            return res.status(400).json({ success: false, message: 'Invalid ticket id' });
        }
        const ticket = await Ticket.findById(ticketId);

        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Ticket not found' });
        }

        res.status(200).json({
            success: true,
            message: 'Ticket fetched successfully',
            data: ticket,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch ticket', 'get ticket');
    }
});

// Only display/prize fields may be edited. Ownership (`user`), claim state and the
// tournament link drive wallet credits and claims, so they are not editable here.
const EDITABLE_TICKET_FIELDS = ['price', 'logo', 'gold_weight', 'silver_weight'];

// Route to update a ticket
router.put('/:ticketId', isAdminLoggedIn, async (req, res) => {
    try {
        const { ticketId } = req.params;
        if (!isValidObjectId(ticketId)) {
            return res.status(400).json({ success: false, message: 'Invalid ticket id' });
        }
        const updates = pick(req.body, EDITABLE_TICKET_FIELDS);
        if (updates.price !== undefined) {
            const price = Number(updates.price);
            if (!Number.isFinite(price) || price < 0) {
                return res.status(400).json({ success: false, message: 'price must be a non-negative number' });
            }
            updates.price = price;
        }

        const updatedTicket = await Ticket.findByIdAndUpdate(
            ticketId,
            { $set: updates },
            { new: true, runValidators: true });

        if (!updatedTicket) {
            return res.status(404).json({ success: false, message: 'Ticket not found' });
        }

        res.status(200).json({
            success: true,
            message: 'Ticket updated successfully',
            data: updatedTicket,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to update ticket', 'update ticket');
    }
});

// Route to delete a single ticket
router.delete('/:ticketId', isAdminLoggedIn, async (req, res) => {
    try {
        const { ticketId } = req.params;
        if (!isValidObjectId(ticketId)) {
            return res.status(400).json({ success: false, message: 'Invalid ticket id' });
        }
        const deletedTicket = await Ticket.findByIdAndDelete(ticketId);

        if (!deletedTicket) {
            return res.status(404).json({ success: false, message: 'Ticket not found' });
        }
        if (isValidObjectId(deletedTicket.tournament_id)) {
            await Tournament.updateOne(
                { _id: deletedTicket.tournament_id },
                { $pull: { tickets: deletedTicket._id }, $inc: { tickets_count: -1 } }
            );
        }

        res.status(200).json({
            success: true,
            message: 'Ticket deleted successfully',
            data: deletedTicket,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to delete ticket', 'delete ticket');
    }
});

// NOTE: the former unauthenticated `GET /claim` stub was removed. It was declared
// after `/:ticketId` (so unreachable) and never sent a response.

export { router as ticketRoute };
