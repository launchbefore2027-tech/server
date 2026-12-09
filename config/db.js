// Package Imports
import mongoose from "mongoose";
import dotenv from "dotenv";

// Custom Imports
import { logDBConnect } from '../utils/usersUtils.js'
import {
  MONGODB_CONNECTION_SUCCSS,
  MONGODB_CONNECTION_FAILURE,
} from "../constants/index.js";

// Load environment variables
dotenv.config();

const MONGO_URI =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/Golden-Scratch";

export const connectDB = async () => {
  try {
    await mongoose.connect(MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    logDBConnect(MONGODB_CONNECTION_SUCCSS);
  } catch (error) {
    logDBConnect(MONGODB_CONNECTION_FAILURE, error);
    process.exit(1); // Exit the process if the connection fails
  }
};
