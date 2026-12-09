// Package Imports
import express from "express";

// Custom imports
import {
    createOrder,
    getUserOrders,
    getOrderDetails,
    updatePaymentDetails,
    cancelOrder
} from '../../controllers/orderController.js';
import Order from '../../models/order.js';
import { authenticateToken, authorizeSelf } from '../../utils/usersUtils.js';

const router = express.Router();

// Ownership guard for /:orderId routes: the order must belong to the user in the
// verified token. Not-found and not-yours answer identically (no id probing).
const ownsOrder = async (req, res, next) => {
    try {
        const order = await Order.findOne({ orderId: req.params.orderId }, 'userId').lean();
        if (!order || !req.user?.id || String(order.userId) !== String(req.user.id)) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }
        next();
    } catch (err) {
        console.error('[order] ownership check failed:', err);
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
};

// Create new order from cart — only for the caller's own account
router.post('/create', authenticateToken, authorizeSelf(req => req.body?.userId), createOrder);

// Get user's orders
router.get('/user/:userId', authenticateToken, authorizeSelf(req => req.params.userId), getUserOrders);

// Get specific order details
router.get('/:orderId', authenticateToken, ownsOrder, getOrderDetails);

// Update payment details
router.put('/:orderId/payment', authenticateToken, ownsOrder, updatePaymentDetails);

// Cancel order (body userId must also be the caller; the controller re-checks it against the order)
router.put('/:orderId/cancel', authenticateToken, authorizeSelf(req => req.body?.userId), ownsOrder, cancelOrder);

export { router as userOrderRoute };
