import mongoose from "mongoose";
import dotenv from "dotenv";
import Ticket from "./models/ticket.js";

// Load environment variables
dotenv.config();

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/Golden-Scratch";

const deleteTickets = async () => {
  try {
    // Connect to database
    await mongoose.connect(MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log("Connected to MongoDB");

    const userId = "SRIKRISHNA-0013-35D9";
    
    // Find and delete all tickets for this user
    const result = await Ticket.deleteMany({ user: userId });
    
    console.log(`Deleted ${result.deletedCount} tickets for user: ${userId}`);
    
    // Close connection
    await mongoose.connection.close();
    console.log("Database connection closed");
    process.exit(0);
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  }
};

deleteTickets();
