// Package Imports
import mongoose from "mongoose";

// Custom imports
import {
  validateNonEmptyString,
  validateEmail,
  validatePhoneNumber,
} from '../utils/usersUtils.js';

// ContactMessage Schema
const contactMessageSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters long"],
      maxlength: [100, "Name must not exceed 100 characters"],
      validate: {
        validator: validateNonEmptyString,
        message: "Name must be a non-empty string",
      },
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      trim: true,
      validate: {
        validator: validateEmail,
        message: "Invalid email format",
      },
    },
    phone: {
      type: String,
      required: [true, "Phone number is required"],
      trim: true,
      validate: {
        validator: function (v) {
          // Remove all non-numeric characters for validation
          const cleanPhone = v.replace(/\D/g, "");
          // Allow 10 digits or 12 digits starting with 91
          return cleanPhone.length === 10 || 
                 (cleanPhone.length === 12 && cleanPhone.startsWith("91"));
        },
        message: "Phone number must be 10 digits or 12 digits with country code +91",
      },
    },
    message: {
      type: String,
      required: [true, "Message is required"],
      trim: true,
      minlength: [10, "Message must be at least 10 characters long"],
      maxlength: [1000, "Message must not exceed 1000 characters"],
      validate: {
        validator: validateNonEmptyString,
        message: "Message must be a non-empty string",
      },
    },
    status: {
      type: String,
      enum: ['pending', 'in-progress', 'solved'],
      default: 'pending'
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    user_id: {
      type: String,
      trim: true,
      default: null
    },
    userName: {
      type: String,
      trim: true,
      default: null
    },
    isActive: {
      type: Boolean,
      default: true
    },
    created_by: {
      type: String,
      default: "User",
      trim: true,
    },
    updated_by: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  }
);

// Indexes for better query performance
contactMessageSchema.index({ status: 1, created_at: -1 });
contactMessageSchema.index({ email: 1 });
contactMessageSchema.index({ isActive: 1 });

// Export Model
export default mongoose.model("ContactMessage", contactMessageSchema);