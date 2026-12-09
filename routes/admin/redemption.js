import express from 'express';
import { 
    getAllRedemptions, 
    updateRedemptionStatus, 
    addTrackingId, 
    getRedemptionByIdAdmin 
} from '../../controllers/redemptionController.js';
import { isAdminLoggedIn } from './admin.js';

const router = express.Router();

router.use(isAdminLoggedIn);

router.get('/', getAllRedemptions);

router.get('/:redemption_id', getRedemptionByIdAdmin);

router.put('/:redemption_id/status', updateRedemptionStatus);

router.put('/:redemption_id/tracking', addTrackingId);

export { router as adminRedemptionRoute };
