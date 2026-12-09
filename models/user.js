// Package Imports
import mongoose from "mongoose";

// Custom imports
import {
  validateNonEmptyString,
  validateEmail,
  validatePhoneNumber,
  validateObject,
} from '../utils/usersUtils.js'; // Import custom validation functions

// Helper function to validate and format Indian phone numbers
const validateAndFormatPhoneNumber = (phoneNumber) => {
  const formattedPhoneNumber = phoneNumber.replace(/\D/g, ""); // Remove non-numeric characters
  if (formattedPhoneNumber.length === 10) {
    return formattedPhoneNumber; // Valid 10-digit number
  } else if (
    formattedPhoneNumber.length === 12 &&
    formattedPhoneNumber.startsWith("91")
  ) {
    return formattedPhoneNumber.substring(2); // Strip country code +91 and validate 10 digits
  }
  return null; // Invalid number if it's not a 10-digit number or 12-digit with country code
};

// Truncate metal wallet values to 2 decimals (e.g. 23.9088876 -> 23.90).
// $inc with decimal ticket points accumulates binary floating point drift
// (14.94 becomes 14.940000000000001); the pre-round to 6 decimals absorbs
// that drift before truncating so 23.999999999999996 reads as 24.00, not 23.99.
const truncateTwoDecimals = (value) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  return Math.floor(Math.round(value * 1e6) / 1e4) / 100;
};

// Cart Item Schema
const cartItemSchema = new mongoose.Schema({
  itemId: { 
    type: String, 
    required: true 
  },
  productType: { 
    type: String, 
    enum: ['GOLD', 'SILVER'], 
    required: true 
  },
  weight: { 
    type: Number, 
    required: true,
    min: [0.1, "Weight must be at least 0.1 grams"]
  },
  pricePerGram: { 
    type: Number, 
    required: true,
    min: [0, "Price per gram cannot be negative"]
  },
  quantity: { 
    type: Number, 
    required: true, 
    min: 1, 
    default: 1 
  },
  totalAmount: { 
    type: Number, 
    required: true,
    min: [0, "Total amount cannot be negative"]
  },
  addedAt: { 
    type: Date, 
    default: Date.now 
  }
});

// User Schema
const userSchema = new mongoose.Schema(
  {
    user_name: {
      type: String,
      required: [true, "User Name is required"],
      trim: true,
      minlength: [3, "User Name must be at least 3 characters long"],
      validate: {
        validator: validateNonEmptyString,
        message: "User Name must be a non-empty string",
      },
    },
    user_id: {
      type: String,
      unique: true,
    },
    email_id: {
      type: String,
      unique: true,
      required: [true, "Email ID is required"],
      trim: true,
      validate: {
        validator: validateEmail,
        message: "Invalid email format",
      },
    },
    mobile_number: {
      type: String,
      unique: true,
      required: [true, "Mobile number is required"],
      validate: {
        validator: function (v) {
          // Use the validateAndFormatPhoneNumber function to validate mobile number with or without country code
          const formattedNumber = validateAndFormatPhoneNumber(v);
          return formattedNumber !== null; // Valid if formatted correctly
        },
        message:
          "Mobile number must be exactly 10 digits (without country code or with +91)",
      },
    },
    alternate_mobile_number: {
      type: String,
      default: "",
      validate: {
        validator: (v) => v === "" || validatePhoneNumber(v),
        message:
          "Alternate mobile number must be exactly 10 digits or left empty",
      },
    },
    address: {
      street: String,
      area: String,
      city: String,
      state: String,
      country: String,
      county: String // legacy misspelling of `country`; kept so stored values still load
    },
    aadhar_card: {
      type: String,
      default: null,
      trim: true,
    },
    pan_card: {
      type: String,
      default: null,
      trim: true,
    },
    // referal_id: {
    //   type: String,
    //   default: "",
    //   trim: true,
    // },
    verified: { type: Boolean, default: false },
    otp: { type: String, default: '' },
    otp_expiry: { type: Date },
    amount_wallet: {
      type: Number,
      default: 0,
      min: [0, "Wallet amount cannot be negative"],
    },
    silver_wallet: {
      type: Number,
      default: 0,
      min: [0, "Silver wallet cannot be negative"],
      get: truncateTwoDecimals,
    },
    gold_wallet: {
      type: Number,
      default: 0,
      min: [0, "Gold wallet cannot be negative"],
      get: truncateTwoDecimals,
    },
    // Embedded Cart
    cart: {
      items: [cartItemSchema],
      subtotal: { 
        type: Number, 
        default: 0,
        min: [0, "Subtotal cannot be negative"]
      },
      totalItems: { 
        type: Number, 
        default: 0,
        min: [0, "Total items cannot be negative"]
      },
      lastUpdated: { 
        type: Date, 
        default: Date.now 
      }
    },
    referrerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    created_by: {
      type: String,
      trim: true,
    },
    updated_by: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: { created_at: "created_at", updated_at: "updated_at" },
    // Apply field getters (wallet truncation) when documents are serialized in API responses
    toJSON: { getters: true },
    toObject: { getters: true },
  }
);

// Pre-save middleware to calculate cart totals
userSchema.pre('save', function(next) {
  if (this.cart && this.cart.items) {
    this.cart.totalItems = this.cart.items.reduce((total, item) => total + item.quantity, 0);
    this.cart.subtotal = this.cart.items.reduce((total, item) => total + item.totalAmount, 0);
    this.cart.lastUpdated = new Date();
  }
  next();
});

// Indexes
userSchema.index({ email_id: 1 }, { unique: true });
userSchema.index({ mobile_number: 1 }, { unique: true });
userSchema.index({ user_id: 1 }, { unique: true });

// Export Model
export default mongoose.model("User", userSchema);
