// Package Imports
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

// Custom Imports
import User from '../models/user.js';
import AppMetaData from "../models/appMetaData.js";

// Get user cart
export const getCart = async (req, res) => {
    try {
        const { userId } = req.params;

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        // Get user with cart
        const user = await User.findById(userId).select('cart');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // Initialize cart if it doesn't exist
        if (!user.cart) {
            user.cart = {
                items: [],
                subtotal: 0,
                totalItems: 0,
                lastUpdated: new Date()
            };
            await user.save();
        }

        return res.status(200).json({
            success: true,
            data: user.cart
        });

    } catch (error) {
        console.error('Get cart error:', error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// Add item to cart
export const addToCart = async (req, res) => {
    try {
        const { userId } = req.params;
        const { productType, weight, quantity = 1 } = req.body;

        // Validation
        if (!productType || !weight) {
            return res.status(400).json({
                success: false,
                message: "Product type and weight are required"
            });
        }

        // Validate product type (only GOLD or SILVER allowed)
        if (!['GOLD', 'SILVER'].includes(productType.toUpperCase())) {
            return res.status(400).json({
                success: false,
                message: "Invalid product type. Only GOLD or SILVER are allowed"
            });
        }

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        // Get user
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }
        const metadata = await AppMetaData.findOne({ _id: 'app_metadata' });

        if (!metadata) {
            return res.status(503).json({
                success: false,
                message: "App metadata not configured. Please set gold/silver prices."
            });
        }

        // Get current market price (you can implement real-time pricing here)
        const pricePerGram = productType.toUpperCase() === 'GOLD'
            ? (metadata.gold_price || 0)
            : (metadata.silver_price || 0);

        // Initialize cart if it doesn't exist
        if (!user.cart) {
            user.cart = {
                items: [],
                subtotal: 0,
                totalItems: 0,
                lastUpdated: new Date()
            };
        }

        // Check if item already exists in cart (same productType and weight)
        const existingItemIndex = user.cart.items.findIndex(
            item => item.productType === productType.toUpperCase() && item.weight === weight
        );

        const totalAmount = weight * pricePerGram * quantity;

        if (existingItemIndex > -1) {
            // Update existing item
            user.cart.items[existingItemIndex].quantity += quantity;
            user.cart.items[existingItemIndex].totalAmount =
                user.cart.items[existingItemIndex].weight *
                user.cart.items[existingItemIndex].pricePerGram *
                user.cart.items[existingItemIndex].quantity;
        } else {
            // Add new item with unique ID
            user.cart.items.push({
                itemId: uuidv4(),
                productType: productType.toUpperCase(),
                weight,
                pricePerGram,
                quantity,
                totalAmount,
                addedAt: new Date()
            });
        }

        // Save user (pre-save middleware will calculate totals)
        await user.save();

        return res.status(200).json({
            success: true,
            message: "Item added to cart successfully",
            data: user.cart
        });

    } catch (error) {
        console.error('Add to cart error:', error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// Update cart item quantity
export const updateCartItem = async (req, res) => {
    try {
        const { userId, itemId } = req.params;
        const { quantity } = req.body;

        // Validation
        if (quantity === undefined || quantity === null) {
            return res.status(400).json({
                success: false,
                message: "Quantity is required"
            });
        }

        if (quantity < 0) {
            return res.status(400).json({
                success: false,
                message: "Quantity cannot be negative"
            });
        }

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        // Validate itemId
        if (!itemId) {
            return res.status(400).json({
                success: false,
                message: "Item ID is required"
            });
        }

        // Get user
        const user = await User.findById(userId);
        if (!user || !user.cart) {
            return res.status(404).json({
                success: false,
                message: "User or cart not found"
            });
        }

        // Find the item by itemId
        const itemIndex = user.cart.items.findIndex(
            item => item.itemId === itemId
        );

        if (itemIndex === -1) {
            return res.status(404).json({
                success: false,
                message: "Item not found in cart"
            });
        }

        if (quantity === 0) {
            // Remove item if quantity is 0
            user.cart.items.splice(itemIndex, 1);
        } else {
            // Update quantity and total amount
            user.cart.items[itemIndex].quantity = quantity;
            user.cart.items[itemIndex].totalAmount =
                user.cart.items[itemIndex].weight *
                user.cart.items[itemIndex].pricePerGram *
                quantity;
        }

        // Save user (pre-save middleware will calculate totals)
        await user.save();

        return res.status(200).json({
            success: true,
            message: "Cart updated successfully",
            data: user.cart
        });

    } catch (error) {
        console.error('Update cart error:', error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// Remove item from cart
export const removeFromCart = async (req, res) => {
    try {
        const { userId, itemId } = req.params;

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        // Validate itemId
        if (!itemId) {
            return res.status(400).json({
                success: false,
                message: "Item ID is required"
            });
        }

        // Get user
        const user = await User.findById(userId);
        if (!user || !user.cart) {
            return res.status(404).json({
                success: false,
                message: "User or cart not found"
            });
        }

        // Find and remove the item by itemId
        const initialLength = user.cart.items.length;
        user.cart.items = user.cart.items.filter(
            item => item.itemId !== itemId
        );

        if (user.cart.items.length === initialLength) {
            return res.status(404).json({
                success: false,
                message: "Item not found in cart"
            });
        }

        // Save user (pre-save middleware will calculate totals)
        await user.save();

        return res.status(200).json({
            success: true,
            message: "Item removed from cart successfully",
            data: user.cart
        });

    } catch (error) {
        console.error('Remove from cart error:', error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};

// Clear cart
export const clearCart = async (req, res) => {
    try {
        const { userId } = req.params;

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        // Get user
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // Clear cart
        user.cart = {
            items: [],
            subtotal: 0,
            totalItems: 0,
            lastUpdated: new Date()
        };

        await user.save();

        return res.status(200).json({
            success: true,
            message: "Cart cleared successfully",
            data: user.cart
        });

    } catch (error) {
        console.error('Clear cart error:', error);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
};