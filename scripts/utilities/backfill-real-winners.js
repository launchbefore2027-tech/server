// One-off backfill: seed app_metadata.real_winners from real GOLD/SILVER prize tickets
// that were already claimed before real winner tracking existed. Safe to re-run:
// recordRealWinner skips tickets that are already recorded.
//
//   node scripts/utilities/backfill-real-winners.js           # dry run (counts only)
//   node scripts/utilities/backfill-real-winners.js --apply   # append missing winners
import mongoose from "mongoose";
import dotenv from "dotenv";
import Ticket from "../../models/ticket.js";
import AppMetaData from "../../models/appMetaData.js";
import { isRealPrizeTicket, recordRealWinner } from "../../utils/realWinners.js";
import { MOCK_WINNING_CODE_PREFIX } from "../../utils/tournamentPrizes.js";

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/Golden-Scratch";
const APPLY = process.argv.includes("--apply");

const run = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log(`Connected to MongoDB (${APPLY ? "APPLY" : "DRY RUN"})`);

    const metadata = await AppMetaData.findOne({ _id: "app_metadata" }, "real_winners").lean();
    if (!metadata) throw new Error("app_metadata document not found");
    const recorded = new Set((metadata.real_winners || []).map((w) => w.ticket_id));

    const tickets = await Ticket.find({
      result: { $in: ["GOLD", "SILVER"] },
      claim_status: { $in: ["CLAIMED", "APPROVED"] },
      user: { $ne: "" },
      winning_code: { $gt: "", $not: new RegExp(`^${MOCK_WINNING_CODE_PREFIX}`) },
    })
      .sort({ updatedAt: 1 })
      .lean();

    const pending = tickets.filter((t) => isRealPrizeTicket(t) && !recorded.has(String(t._id)));
    console.log(`Claimed real prize tickets: ${tickets.length}, already recorded: ${recorded.size}, to add: ${pending.length}`);

    if (APPLY) {
      let added = 0;
      for (const ticket of pending) {
        // updatedAt is when the ticket was last written, i.e. its claim time
        if (await recordRealWinner(ticket, { wonAt: ticket.updatedAt })) added++;
      }
      console.log(`Appended ${added} real winners (${pending.length - added} skipped: unknown user or already present)`);
    }

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  }
};

run();
