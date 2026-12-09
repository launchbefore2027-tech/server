// Package Imports
import express from "express";

// Custom imports
import { 
    createFAQ, 
    getAllFAQs, 
    getFAQById, 
    updateFAQ, 
    deleteFAQ 
} from '../../controllers/faqController.js';
import { isAdminLoggedIn } from "./admin.js";

const router = express.Router();

// Create a new FAQ
router.post('/create', isAdminLoggedIn, createFAQ);

// Get all FAQs (includes both active and inactive)
router.get('/', isAdminLoggedIn, getAllFAQs);

// Get single FAQ by ID
router.get('/:faqId', isAdminLoggedIn, getFAQById);

// Update FAQ
router.put('/:faqId', isAdminLoggedIn, updateFAQ);

// Delete FAQ
router.delete('/:faqId', isAdminLoggedIn, deleteFAQ);

export { router as faqRoute };
