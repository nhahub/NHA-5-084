import { Router } from 'express';
import { requireAdmin, requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { addBullionsSchema, transferBullionsSchema } from './bullion.schema.js';
import { addBullions, listBullions, transferBullions } from './bullion.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/:id/bullions', requireBranchAccess('id'), asyncHandler(listBullions));
router.post('/:id/bullions', requireBranchAccess('id'), validate(addBullionsSchema), asyncHandler(addBullions));
router.post('/:id/bullions/transfer', requireAdmin, validate(transferBullionsSchema), asyncHandler(transferBullions));

export default router;