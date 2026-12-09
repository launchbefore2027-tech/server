// Package Imports
import express from "express";

// Custom imports
import { 
    getAllContactMessages, 
    getContactMessageById, 
    updateContactMessageStatus,
    updateContactStatus
} from '../../controllers/contactController.js';
// Contact messages contain user PII, so these routes are ADMIN-only (they used
// to accept any logged-in user's token via authenticateToken).
import { isAdminLoggedIn } from './admin.js';

const router = express.Router();

// Get all contact messages (admin only)
router.get('/', isAdminLoggedIn, getAllContactMessages);

// Get specific contact message by ID (admin only)
router.get('/:messageId', isAdminLoggedIn, getContactMessageById);

// Update contact message status - OLD method (admin only)
router.put('/:messageId/status', isAdminLoggedIn, updateContactMessageStatus);

// NEW PATCH endpoint - Update contact status with email notifications (admin only)
router.patch('/:id/status', isAdminLoggedIn, updateContactStatus);

export { router as adminContactRoute };