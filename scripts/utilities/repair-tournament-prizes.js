// Repair tournaments whose tickets were generated before their products were added:
// assigns unused winning codes and weights to prize tickets missing them and recomputes
// total_gold_grams / total_silver_grams (same logic as adding a product, see
// utils/tournamentPrizes.js). Existing codes and weights are never changed; safe to re-run.
//
//   node scripts/utilities/repair-tournament-prizes.js           # dry run (shows changes)
//   node scripts/utilities/repair-tournament-prizes.js --apply   # write them
import mongoose from "mongoose";
import dotenv from "dotenv";
import Tournament from "../../models/tournament.js";
import { syncTournamentPrizes } from "../../utils/tournamentPrizes.js";

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/Golden-Scratch";
const APPLY = process.argv.includes("--apply");

const run = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log(`Connected to MongoDB (${APPLY ? "APPLY" : "DRY RUN"})`);

    const tournaments = await Tournament.find({}, "_id").lean();
    for (const { _id } of tournaments) {
      const summary = await syncTournamentPrizes(_id, { dryRun: !APPLY });
      if (!summary) continue;
      const { name, codesAssigned, ticketUpdates, before, after } = summary;
      console.log(
        `${name}: ${ticketUpdates} ticket(s) ${APPLY ? "updated" : "to update"} (${codesAssigned} code(s) assigned), ` +
        `gold ${before.gold}g -> ${after.gold}g, silver ${before.silver}g -> ${after.silver}g`
      );
    }

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  }
};

run();
