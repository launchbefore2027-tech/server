import express from 'express';
import { createRedemption, getUserRedemptions, getRedemptionDetails } from '../controllers/redemptionController.js';
import { authenticateToken, authorizeSelf } from '../utils/usersUtils.js';

const router = express.Router();

// All routes are protected by auth middleware
router.use(authenticateToken);

// Create new redemption request — the target user_id (which wallet gets debited)
// must be the authenticated user, preventing redeeming another user's balance.
router.post('/create', authorizeSelf(req => req.body.user_id), createRedemption);

// Get user's redemption history — only your own.
router.get('/user/:user_id', authorizeSelf(req => req.params.user_id), getUserRedemptions);

// Get specific redemption details
router.get('/:redemption_id', getRedemptionDetails);

export { router as redemptionRoute };
