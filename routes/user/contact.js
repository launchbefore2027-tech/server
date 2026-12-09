// Package Imports
import express from "express";

// Custom imports
import { submitContactMessage } from '../../controllers/contactController.js';

const router = express.Router();

// Submit contact form (no authentication required for public access)
router.post('/', submitContactMessage);

export { router as contactRoute };