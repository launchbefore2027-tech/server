// Package Imports
import express from "express";

// Custom imports
import {
    getAllOrders,
    getOrderDetails,
    approveOrder,
    verifyPayment,
    updateOrderStatus,
    cancelOrderAdmin,
    getOrderAnalytics
} from '../../controllers/adminOrderController.js';
import { isAdminLoggedIn } from './admin.js';

const router = express.Router();

// Get all orders (admin view)
router.get('/', isAdminLoggedIn, getAllOrders);

// Get order analytics (must be declared before '/:orderId', which would
// otherwise capture "analytics" as an order id and make this unreachable)
router.get('/analytics', isAdminLoggedIn, getOrderAnalytics);

// Get single order details (admin view)
router.get('/:orderId', isAdminLoggedIn, getOrderDetails);

// Approve order
router.put('/:orderId/approve', isAdminLoggedIn, approveOrder);

// Reject order (same as cancel but at INITIATED status)
router.put('/:orderId/reject', isAdminLoggedIn, cancelOrderAdmin);

// Verify payment
router.put('/:orderId/verify-payment', isAdminLoggedIn, verifyPayment);

// Update order status (Ready for Delivery, Out for Delivery, Delivered)
router.put('/:orderId/status', isAdminLoggedIn, updateOrderStatus);

// Cancel order (admin)
router.put('/:orderId/cancel', isAdminLoggedIn, cancelOrderAdmin);

export { router as adminOrderRoute };