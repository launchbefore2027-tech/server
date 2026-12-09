// Package Imports
import FAQ from '../models/faq.js';
import mongoose from 'mongoose';

// Create a new FAQ
export const createFAQ = async (req, res) => {
    try {
        const { question, answer, status, created_by } = req.body;

        // Validation
        if (!question || !answer) {
            return res.status(400).json({
                success: false,
                message: "Question and answer are required"
            });
        }

        // Create new FAQ
        const newFAQ = new FAQ({
            question,
            answer,
            status: status || 'active',
            created_by: created_by || req.user?._id,
            updated_by: created_by || req.user?._id
        });

        await newFAQ.save();

        res.status(201).json({
            success: true,
            message: "FAQ created successfully",
            data: newFAQ
        });

    } catch (error) {
        console.error("Create FAQ error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get all FAQs (for admin - includes inactive)
export const getAllFAQs = async (req, res) => {
    try {
        const { status, page = 1, limit = 50 } = req.query;

        const query = {};
        if (status) query.status = status;

        const faqs = await FAQ.find(query)
            .populate('created_by', 'username')
            .populate('updated_by', 'username')
            .sort({ created_at: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit);

        const totalFAQs = await FAQ.countDocuments(query);

        res.status(200).json({
            success: true,
            data: faqs,
            totalPages: Math.ceil(totalFAQs / limit),
            currentPage: parseInt(page),
            totalCount: totalFAQs
        });

    } catch (error) {
        console.error("Get all FAQs error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get active FAQs only (for users/app)
export const getActiveFAQs = async (req, res) => {
    try {
        const faqs = await FAQ.find({ status: 'active' })
            .select('question answer created_at updated_at')
            .sort({ created_at: -1 });

        res.status(200).json({
            success: true,
            data: faqs
        });

    } catch (error) {
        console.error("Get active FAQs error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get single FAQ by ID
export const getFAQById = async (req, res) => {
    try {
        const { faqId } = req.params;

        // Validate FAQ ID
        if (!mongoose.Types.ObjectId.isValid(faqId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid FAQ ID"
            });
        }

        const faq = await FAQ.findById(faqId)
            .populate('created_by', 'username')
            .populate('updated_by', 'username');

        if (!faq) {
            return res.status(404).json({
                success: false,
                message: "FAQ not found"
            });
        }

        res.status(200).json({
            success: true,
            data: faq
        });

    } catch (error) {
        console.error("Get FAQ by ID error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Update FAQ
export const updateFAQ = async (req, res) => {
    try {
        const { faqId } = req.params;
        const { question, answer, status, updated_by } = req.body;

        // Validate FAQ ID
        if (!mongoose.Types.ObjectId.isValid(faqId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid FAQ ID"
            });
        }

        const updateData = {
            updated_by: updated_by || req.user?._id
        };

        if (question !== undefined) updateData.question = question;
        if (answer !== undefined) updateData.answer = answer;
        if (status !== undefined) updateData.status = status;

        const updatedFAQ = await FAQ.findByIdAndUpdate(
            faqId,
            { $set: updateData },
            { new: true, runValidators: true }
        ).populate('created_by', 'username')
         .populate('updated_by', 'username');

        if (!updatedFAQ) {
            return res.status(404).json({
                success: false,
                message: "FAQ not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "FAQ updated successfully",
            data: updatedFAQ
        });

    } catch (error) {
        console.error("Update FAQ error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Delete FAQ
export const deleteFAQ = async (req, res) => {
    try {
        const { faqId } = req.params;

        // Validate FAQ ID
        if (!mongoose.Types.ObjectId.isValid(faqId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid FAQ ID"
            });
        }

        const deletedFAQ = await FAQ.findByIdAndDelete(faqId);

        if (!deletedFAQ) {
            return res.status(404).json({
                success: false,
                message: "FAQ not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "FAQ deleted successfully",
            data: deletedFAQ
        });

    } catch (error) {
        console.error("Delete FAQ error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};
