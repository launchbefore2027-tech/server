// Package Imports
import express from "express";

// Custom imports
import { getActiveFAQs } from '../../controllers/faqController.js';

const router = express.Router();

// Get all active FAQs (public route for app users)
router.get('/', getActiveFAQs);

export { router as userFaqRoute };
