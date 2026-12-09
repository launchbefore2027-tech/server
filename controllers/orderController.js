// Package Imports
import Order from '../models/order.js';
import User from '../models/user.js';
import mongoose from 'mongoose';

// Create a new order from cart
export const createOrder = async (req, res) => {
    try {
        const { userId, deliveryAddress, notes } = req.body;

        // Validation
        if (!userId || !deliveryAddress) {
            return res.status(400).json({
                success: false,
                message: "User ID and delivery address are required"
            });
        }

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        // Check if user exists and get cart
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // Check if cart exists and has items
        if (!user.cart || !user.cart.items || user.cart.items.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Cart is empty"
            });
        }

        // Prepare order items from cart (no productId needed for Gold/Silver)
        const orderItems = user.cart.items.map(item => ({
            productId: null, // No product reference for Gold/Silver simple products
            productType: item.productType,
            weight: item.weight,
            pricePerGram: item.pricePerGram,
            quantity: item.quantity,
            totalAmount: item.totalAmount
        }));

        // Calculate totals
        const subtotal = user.cart.subtotal;
        const tax = subtotal * 0.03; // 3% tax
        const deliveryCharge = subtotal > 50000 ? 0 : 200; // Free delivery above ₹50k
        const totalAmount = subtotal + tax + deliveryCharge;

        // Generate unique order ID
        const orderCount = await Order.countDocuments();
        const orderId = `ORD-${new Date().getFullYear()}-${String(orderCount + 1).padStart(6, '0')}`;

        // Create new order
        const newOrder = new Order({
            orderId,
            userId,
            items: orderItems,
            subtotal,
            tax,
            deliveryCharge,
            totalAmount,
            deliveryAddress,
            notes,
            payment: {
                amount: totalAmount
            }
        });

        await newOrder.save();

        // Clear the user's cart
        user.cart = {
            items: [],
            subtotal: 0,
            totalItems: 0,
            lastUpdated: new Date()
        };
        await user.save();

        res.status(201).json({
            success: true,
            message: "Order created successfully",
            data: {
                orderId: newOrder.orderId,
                totalAmount: newOrder.totalAmount,
                status: newOrder.status
            }
        });

    } catch (error) {
        console.error("Create order error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get user's orders
export const getUserOrders = async (req, res) => {
    try {
        const { userId } = req.params;
        const { page = 1, limit = 10, status } = req.query;

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        const query = { userId, isActive: true };
        if (status) query.status = status;

        const orders = await Order.find(query)
            .sort({ created_at: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit);

        const totalOrders = await Order.countDocuments(query);

        res.status(200).json({
            success: true,
            data: {
                orders,
                totalPages: Math.ceil(totalOrders / limit),
                currentPage: parseInt(page),
                totalOrders
            }
        });

    } catch (error) {
        console.error("Get user orders error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get specific order details
export const getOrderDetails = async (req, res) => {
    try {
        const { orderId } = req.params;

        const order = await Order.findOne({ orderId })
            .populate('userId', 'user_name email_id mobile_number')
            .populate('approvedBy', 'username');

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        res.status(200).json({
            success: true,
            data: order
        });

    } catch (error) {
        console.error("Get order details error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Update payment details
export const updatePaymentDetails = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { transactionId, paymentProof, paymentDate } = req.body;

        const order = await Order.findOne({ orderId });
        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        // Validate that order is in correct status for payment
        if (!['APPROVED', 'PAYMENT_PENDING'].includes(order.status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot update payment for order with status: ${order.status}`
            });
        }

        // Update payment details
        order.payment.transactionId = transactionId;
        order.payment.paymentProof = paymentProof;
        order.payment.paymentDate = paymentDate || new Date();
        order.payment.status = 'COMPLETED';

        // Update order status to payment pending if it was approved
        if (order.status === 'APPROVED') {
            order.status = 'PAYMENT_PENDING';
            
            // Add to status history
            order.statusHistory.push({
                status: 'PAYMENT_PENDING',
                updatedAt: new Date(),
                notes: 'Payment details submitted by user'
            });
        }

        await order.save();

        res.status(200).json({
            success: true,
            message: "Payment details updated successfully",
            data: {
                orderId: order.orderId,
                paymentStatus: order.payment.status,
                orderStatus: order.status
            }
        });

    } catch (error) {
        console.error("Update payment details error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Cancel order
export const cancelOrder = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { userId, cancellationReason } = req.body;

        // Validate userId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID"
            });
        }

        const order = await Order.findOne({ orderId });
        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        // Verify the order belongs to the user
        if (order.userId.toString() !== userId) {
            return res.status(403).json({
                success: false,
                message: "Unauthorized to cancel this order"
            });
        }

        // Check if order can be cancelled
        const cancellableStatuses = ['INITIATED', 'APPROVED', 'PAYMENT_PENDING'];
        if (!cancellableStatuses.includes(order.status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot cancel order with status: ${order.status}`
            });
        }

        // Update order status
        order.status = 'CANCELLED';
        order.cancellationReason = cancellationReason;
        order.cancelledBy = userId;
        order.cancelledByType = 'User';
        order.cancelledAt = new Date();

        // Add to status history
        order.statusHistory.push({
            status: 'CANCELLED',
            updatedAt: new Date(),
            notes: `Cancelled by user: ${cancellationReason || 'No reason provided'}`
        });

        await order.save();

        res.status(200).json({
            success: true,
            message: "Order cancelled successfully",
            data: {
                orderId: order.orderId,
                status: order.status
            }
        });

    } catch (error) {
        console.error("Cancel order error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};