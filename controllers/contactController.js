// Package Imports
import ContactMessage from '../models/contactMessage.js';
import User from '../models/user.js';
import mongoose from 'mongoose';
import { sendEmail } from '../utils/email/emailService.js';
import { emailTemplates } from '../utils/email/emailTemplates.js';

// Submit contact form (POST /contact)
export const submitContactMessage = async (req, res) => {
    try {
        const { name, email, phone, message, user_id } = req.body;
        const userId = req.user?.userId; // Get userId from authenticated user if available

        // Validation
        if (!name || !email || !phone || !message) {
            return res.status(400).json({
                success: false,
                message: "All fields (name, email, phone, message) are required"
            });
        }

        // Additional validation for message length
        if (message.trim().length < 10) {
            return res.status(400).json({
                success: false,
                message: "Message must be at least 10 characters long"
            });
        }

        if (message.trim().length > 1000) {
            return res.status(400).json({
                success: false,
                message: "Message must not exceed 1000 characters"
            });
        }

        // Prepare contact message data
        const contactData = {
            name: name.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            message: message.trim(),
            created_by: "User"
        };

        // If user_id is provided (custom user ID), save it directly
        if (user_id) {
            contactData.user_id = user_id.trim();
            
            // Also try to find the user and save MongoDB ObjectId and userName
            const user = await User.findOne({ user_id: user_id.trim() });
            if (user) {
                contactData.userId = user._id;
                contactData.userName = user.user_name;
            }
        } else if (userId) {
            // Fallback: If only JWT userId is available
            const user = await User.findOne({ user_id: userId });
            if (user) {
                contactData.userId = user._id;
                contactData.user_id = user.user_id;
                contactData.userName = user.user_name;
            }
        }

        // Create new contact message
        const newContactMessage = new ContactMessage(contactData);

        await newContactMessage.save();

        res.status(201).json({
            success: true,
            message: "Your message has been submitted successfully. We will get back to you soon!",
            data: {
                id: newContactMessage._id,
                submittedAt: newContactMessage.created_at
            }
        });

    } catch (error) {
        console.error("Submit contact message error:", error);
        
        // Handle validation errors
        if (error.name === 'ValidationError') {
            const validationErrors = Object.values(error.errors).map(err => err.message);
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: validationErrors
            });
        }

        res.status(500).json({
            success: false,
            message: "Internal server error. Please try again later.",
            error: error.message
        });
    }
};

// Get all contact messages for admin (GET /contact)
export const getAllContactMessages = async (req, res) => {
    try {
        const { page = 1, limit = 20, status, search } = req.query;
        
        // Build query
        const query = { isActive: true };
        
        if (status && ['pending', 'in-progress', 'solved', 'NEW', 'READ', 'REPLIED', 'CLOSED'].includes(status)) {
            query.status = status;
        }
        
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { message: { $regex: search, $options: 'i' } }
            ];
        }

        // Get messages with pagination
        const contactMessages = await ContactMessage.find(query)
            .sort({ created_at: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .select('name email phone message status userName userId user_id created_at updated_at')
            .populate('userId', 'user_name email_id user_id');

        const totalMessages = await ContactMessage.countDocuments(query);

        // Get status counts for dashboard
        const statusCounts = await ContactMessage.aggregate([
            { $match: { isActive: true } },
            { $group: { _id: '$status', count: { $sum: 1 } } }
        ]);

        const statusCountsFormatted = statusCounts.reduce((acc, item) => {
            acc[item._id] = item.count;
            return acc;
        }, {});

        res.status(200).json({
            success: true,
            data: {
                messages: contactMessages,
                pagination: {
                    totalPages: Math.ceil(totalMessages / limit),
                    currentPage: parseInt(page),
                    totalMessages,
                    limit: parseInt(limit)
                },
                statusCounts: statusCountsFormatted
            }
        });

    } catch (error) {
        console.error("Get contact messages error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get specific contact message by ID
export const getContactMessageById = async (req, res) => {
    try {
        const { messageId } = req.params;

        // Validate messageId
        if (!mongoose.Types.ObjectId.isValid(messageId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid message ID"
            });
        }

        const contactMessage = await ContactMessage.findById(messageId);

        if (!contactMessage) {
            return res.status(404).json({
                success: false,
                message: "Contact message not found"
            });
        }

        // Mark as read if it was NEW
        if (contactMessage.status === 'NEW') {
            contactMessage.status = 'READ';
            contactMessage.updated_by = "Admin";
            await contactMessage.save();
        }

        res.status(200).json({
            success: true,
            data: contactMessage
        });

    } catch (error) {
        console.error("Get contact message by ID error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Update contact message status (for admin) - OLD METHOD (keeping for backward compatibility)
export const updateContactMessageStatus = async (req, res) => {
    try {
        const { messageId } = req.params;
        const { status, adminNotes } = req.body;

        // Validate messageId
        if (!mongoose.Types.ObjectId.isValid(messageId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid message ID"
            });
        }

        // Validate status
        if (!['NEW', 'READ', 'REPLIED', 'CLOSED', 'pending', 'in-progress', 'solved'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid status. Allowed values: pending, in-progress, solved, NEW, READ, REPLIED, CLOSED"
            });
        }

        const contactMessage = await ContactMessage.findById(messageId);

        if (!contactMessage) {
            return res.status(404).json({
                success: false,
                message: "Contact message not found"
            });
        }

        // Update status
        contactMessage.status = status;
        contactMessage.updated_by = "Admin";
        
        if (adminNotes) {
            contactMessage.adminNotes = adminNotes;
        }

        await contactMessage.save();

        res.status(200).json({
            success: true,
            message: "Contact message status updated successfully",
            data: {
                id: contactMessage._id,
                status: contactMessage.status,
                updatedAt: contactMessage.updated_at
            }
        });

    } catch (error) {
        console.error("Update contact message status error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// NEW PATCH endpoint - Update contact status with email notifications
export const updateContactStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        // Validate message ID
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid contact message ID"
            });
        }

        // Validate status
        if (!['pending', 'in-progress', 'solved'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid status. Allowed values: pending, in-progress, solved"
            });
        }

        // Find the contact message
        const contactMessage = await ContactMessage.findById(id);

        if (!contactMessage) {
            return res.status(404).json({
                success: false,
                message: "Contact message not found"
            });
        }

        // Store old status for comparison
        const oldStatus = contactMessage.status;

        // Update status
        contactMessage.status = status;
        contactMessage.updated_by = "Admin";
        await contactMessage.save();

        // Send email notification based on status change
        const userName = contactMessage.userName || contactMessage.name;
        const userEmail = contactMessage.email;

        try {
            if (status === 'in-progress' && oldStatus !== 'in-progress') {
                // Send "in-progress" email
                const emailContent = emailTemplates.contactStatusInProgress(userName, contactMessage.message);
                await sendEmail(userEmail, emailContent.subject, emailContent.html);
                console.log(`In-progress email sent to ${userEmail}`);
            } else if (status === 'solved' && oldStatus !== 'solved') {
                // Send "solved" email
                const emailContent = emailTemplates.contactStatusSolved(userName, contactMessage.message);
                await sendEmail(userEmail, emailContent.subject, emailContent.html);
                console.log(`Solved email sent to ${userEmail}`);
            }
        } catch (emailError) {
            console.error('Error sending status update email:', emailError);
            // Don't fail the request if email fails, just log it
        }

        res.status(200).json({
            success: true,
            message: "Contact status updated successfully",
            data: {
                id: contactMessage._id,
                name: contactMessage.name,
                email: contactMessage.email,
                phone: contactMessage.phone,
                message: contactMessage.message,
                status: contactMessage.status,
                userName: contactMessage.userName,
                userId: contactMessage.userId,
                created_at: contactMessage.created_at,
                updated_at: contactMessage.updated_at
            }
        });

    } catch (error) {
        console.error("Update contact status error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error. Please try again later.",
            error: error.message
        });
    }
};