// Package Imports
import Order from '../models/order.js';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import mongoose from 'mongoose';

// Get all orders (admin view)
export const getAllOrders = async (req, res) => {
    try {
        const { page = 1, limit = 10, status, startDate, endDate } = req.query;

        // Build query
        const query = { isActive: true };
        if (status) query.status = status;
        if (startDate || endDate) {
            query.created_at = {};
            if (startDate) query.created_at.$gte = new Date(startDate);
            if (endDate) query.created_at.$lte = new Date(endDate);
        }

        const orders = await Order.find(query)
            .populate('userId', 'user_name email_id mobile_number')
            .populate('items.productId', 'name type logo')
            .populate('approvedBy', 'username')
            .sort({ created_at: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit);

        const totalOrders = await Order.countDocuments(query);

        // Get order statistics
        const stats = await Order.aggregate([
            { $match: { isActive: true } },
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 },
                    totalAmount: { $sum: '$totalAmount' }
                }
            }
        ]);

        // Transform orders to include user_details field
        const transformedOrders = orders.map(order => {
            const orderObj = order.toObject();
            orderObj.user_details = orderObj.userId;
            delete orderObj.userId;
            return orderObj;
        });

        res.status(200).json({
            success: true,
            data: {
                orders: transformedOrders,
                totalPages: Math.ceil(totalOrders / limit),
                currentPage: parseInt(page),
                totalOrders,
                stats
            }
        });

    } catch (error) {
        console.error("Get all orders error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get single order details (admin view)
export const getOrderDetails = async (req, res) => {
    try {
        const { orderId } = req.params;

        const order = await Order.findOne({ orderId, isActive: true })
            .populate('userId', 'user_name email_id mobile_number')
            .populate('items.productId', 'name type logo')
            .populate('approvedBy', 'username');

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        // Transform order to include user_details field
        const orderObj = order.toObject();
        orderObj.user_details = orderObj.userId;
        delete orderObj.userId;

        res.status(200).json({
            success: true,
            data: orderObj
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

// Approve order
export const approveOrder = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { adminId, notes, expectedDeliveryDate } = req.body;

        // Get admin ID from token instead of relying on frontend
        const adminUser = await Admin.findOne({ username: req.user.username });
        const actualAdminId = adminUser ? adminUser._id : null;

        console.log(`Approving order with orderId: ${orderId}`);
        const order = await Order.findOne({ orderId, isActive: true });
        if (!order) {
            // Debug: Show what orders exist
            const existingOrders = await Order.find({ isActive: true }).select('orderId _id status').limit(5);
            console.log('Existing orders:', existingOrders);
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        if (order.status !== 'INITIATED') {
            return res.status(400).json({
                success: false,
                message: `Cannot approve order with status: ${order.status}`
            });
        }

        // Update order status
        order.status = 'APPROVED';
        order.approvedBy = actualAdminId;
        order.approvedAt = new Date();
        order.expectedDeliveryDate = expectedDeliveryDate ? new Date(expectedDeliveryDate) : null;

        // Generate QR code data for payment
        order.payment.qrCodeData = `upi://pay?pa=business@okaxis&pn=GoldenScratch&am=${order.totalAmount}&tn=${order.orderId}`;

        // Add to status history
        order.statusHistory.push({
            status: 'APPROVED',
            updatedBy: actualAdminId,
            updatedAt: new Date(),
            notes: notes || 'Order approved by admin'
        });

        await order.save();

        res.status(200).json({
            success: true,
            message: "Order approved successfully",
            data: {
                orderId: order.orderId,
                status: order.status,
                qrCodeData: order.payment.qrCodeData
            }
        });

    } catch (error) {
        console.error("Approve order error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Verify payment
export const verifyPayment = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { adminId, notes, isValid } = req.body;

        // Get admin ID from token
        const adminUser = await Admin.findOne({ username: req.user.username });
        const actualAdminId = adminUser ? adminUser._id : null;

        const order = await Order.findOne({ orderId, isActive: true });
        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        if (!['APPROVED', 'PAYMENT_PENDING'].includes(order.status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot verify payment for order with status: ${order.status}`
            });
        }

        if (isValid) {
            // Payment verified successfully
            order.status = 'PAYMENT_VERIFIED';
            order.payment.status = 'VERIFIED';
            order.payment.verifiedBy = actualAdminId;
            order.payment.verifiedAt = new Date();

            order.statusHistory.push({
                status: 'PAYMENT_VERIFIED',
                updatedBy: actualAdminId,
                updatedAt: new Date(),
                notes: notes || 'Payment verified successfully'
            });
        } else {
            // Payment verification failed
            order.payment.status = 'FAILED';
            
            order.statusHistory.push({
                status: 'PAYMENT_PENDING',
                updatedBy: actualAdminId,
                updatedAt: new Date(),
                notes: notes || 'Payment verification failed'
            });
        }

        await order.save();

        res.status(200).json({
            success: true,
            message: isValid ? "Payment verified successfully" : "Payment verification failed",
            data: {
                orderId: order.orderId,
                status: order.status,
                paymentStatus: order.payment.status
            }
        });

    } catch (error) {
        console.error("Verify payment error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Update order status (Ready for Delivery, Out for Delivery, Delivered)
export const updateOrderStatus = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { adminId, newStatus, notes, deliveryAgent } = req.body;

        // Get admin ID from token
        const adminUser = await Admin.findOne({ username: req.user.username });
        const actualAdminId = adminUser ? adminUser._id : null;

        const validStatuses = ['READY_FOR_DELIVERY', 'OUT_FOR_DELIVERY', 'DELIVERED'];
        if (!validStatuses.includes(newStatus)) {
            return res.status(400).json({
                success: false,
                message: "Invalid status"
            });
        }

        const order = await Order.findOne({ orderId, isActive: true });
        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        // Status flow validation
        const statusFlow = {
            'PAYMENT_VERIFIED': ['READY_FOR_DELIVERY'],
            'READY_FOR_DELIVERY': ['OUT_FOR_DELIVERY'],
            'OUT_FOR_DELIVERY': ['DELIVERED']
        };

        if (!statusFlow[order.status] || !statusFlow[order.status].includes(newStatus)) {
            return res.status(400).json({
                success: false,
                message: `Cannot change status from ${order.status} to ${newStatus}`
            });
        }

        // Update order status
        order.status = newStatus;

        // Handle delivery agent assignment for OUT_FOR_DELIVERY
        if (newStatus === 'OUT_FOR_DELIVERY' && deliveryAgent) {
            order.deliveryAgent = {
                name: deliveryAgent.name,
                contact: deliveryAgent.contact,
                assignedAt: new Date()
            };
        }

        // Set actual delivery date for DELIVERED status
        if (newStatus === 'DELIVERED') {
            order.actualDeliveryDate = new Date();
        }

        // Add to status history
        order.statusHistory.push({
            status: newStatus,
            updatedBy: actualAdminId,
            updatedAt: new Date(),
            notes: notes || `Status updated to ${newStatus}`
        });

        await order.save();

        res.status(200).json({
            success: true,
            message: `Order status updated to ${newStatus}`,
            data: {
                orderId: order.orderId,
                status: order.status,
                deliveryAgent: order.deliveryAgent
            }
        });

    } catch (error) {
        console.error("Update order status error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Cancel order (admin)
export const cancelOrderAdmin = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { adminId, cancellationReason } = req.body;

        // Get admin ID from token
        const adminUser = await Admin.findOne({ username: req.user.username });
        const actualAdminId = adminUser ? adminUser._id : null;

        const order = await Order.findOne({ orderId, isActive: true });
        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        // Check if order can be cancelled
        if (['DELIVERED', 'CANCELLED'].includes(order.status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot cancel order with status: ${order.status}`
            });
        }

        // Update order status
        order.status = 'CANCELLED';
        order.cancellationReason = cancellationReason;
        order.cancelledBy = actualAdminId;
        order.cancelledByType = 'Admin';
        order.cancelledAt = new Date();

        // Add to status history
        order.statusHistory.push({
            status: 'CANCELLED',
            updatedBy: actualAdminId,
            updatedAt: new Date(),
            notes: `Cancelled by admin: ${cancellationReason}`
        });

        await order.save();

        res.status(200).json({
            success: true,
            message: "Order cancelled successfully"
        });

    } catch (error) {
        console.error("Cancel order (admin) error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Get order analytics
export const getOrderAnalytics = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        // Build date filter
        const dateFilter = {};
        if (startDate || endDate) {
            dateFilter.created_at = {};
            if (startDate) dateFilter.created_at.$gte = new Date(startDate);
            if (endDate) dateFilter.created_at.$lte = new Date(endDate);
        }

        // Get analytics data
        const analytics = await Order.aggregate([
            { $match: { isActive: true, ...dateFilter } },
            {
                $group: {
                    _id: null,
                    totalOrders: { $sum: 1 },
                    totalRevenue: { $sum: '$totalAmount' },
                    averageOrderValue: { $avg: '$totalAmount' },
                    statusBreakdown: {
                        $push: {
                            status: '$status',
                            amount: '$totalAmount'
                        }
                    }
                }
            }
        ]);

        // Get monthly trends
        const monthlyTrends = await Order.aggregate([
            { $match: { isActive: true, ...dateFilter } },
            {
                $group: {
                    _id: {
                        year: { $year: '$created_at' },
                        month: { $month: '$created_at' }
                    },
                    orders: { $sum: 1 },
                    revenue: { $sum: '$totalAmount' }
                }
            },
            { $sort: { '_id.year': -1, '_id.month': -1 } }
        ]);

        res.status(200).json({
            success: true,
            data: {
                analytics: analytics[0] || {
                    totalOrders: 0,
                    totalRevenue: 0,
                    averageOrderValue: 0,
                    statusBreakdown: []
                },
                monthlyTrends
            }
        });

    } catch (error) {
        console.error("Get order analytics error:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};