import { Router } from 'express';
import { requireAdmin, requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { convertSilverSchema, silverLogQuerySchema, silverPurchaseSchema, silverTransferSchema, updateSilverSchema } from './silver.schema.js';
import { addSilverPurchase, convertSilver, getSilver, getSilverAvgCost, getSilverLog, transferSilver, updateSilver } from './silver.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/:id/silver', requireBranchAccess('id'), asyncHandler(getSilver));
router.get('/:id/silver/avg-cost', requireBranchAccess('id'), asyncHandler(getSilverAvgCost));
router.patch('/:id/silver', requireBranchAccess('id'), validate(updateSilverSchema), asyncHandler(updateSilver));
router.post('/:id/silver/purchases', requireAdmin, validate(silverPurchaseSchema), asyncHandler(addSilverPurchase));
router.post('/:id/silver/convert', requireAdmin, validate(convertSilverSchema), asyncHandler(convertSilver));
router.get('/:id/silver/log', requireBranchAccess('id'), validate(silverLogQuerySchema, 'query'), asyncHandler(getSilverLog));
router.post('/:id/silver/transfer', requireAdmin, validate(silverTransferSchema), asyncHandler(transferSilver));

export default router;
