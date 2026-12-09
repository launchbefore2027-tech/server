// Package Imports
import express from "express";

// Custom imports
import {
    getCart,
    addToCart,
    updateCartItem,
    removeFromCart,
    clearCart
} from '../../controllers/cartController.js';
import { authenticateToken, authorizeSelf } from '../../utils/usersUtils.js';

const router = express.Router();

// Ownership guard: the :userId in the path must match the authenticated user.
const ownsCart = authorizeSelf(req => req.params.userId);

// Get user cart
router.get('/:userId', authenticateToken, ownsCart, getCart);

// Add item to cart
router.post('/:userId/items', authenticateToken, ownsCart, addToCart);

// Update item quantity in cart
router.put('/:userId/items/:itemId', authenticateToken, ownsCart, updateCartItem);

// Remove item from cart
router.delete('/:userId/items/:itemId', authenticateToken, ownsCart, removeFromCart);

// Clear cart
router.delete('/:userId/clear', authenticateToken, ownsCart, clearCart);

export { router as userCartRoute };