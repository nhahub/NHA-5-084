import { Router } from 'express';
import { requireAdmin, requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  createBranchSchema,
  paramBullionIdSchema,
  paramIdSchema,
  silverStockParamsSchema,
  updateBranchSchema,
  updateSilverStockSchema,
} from './branches.schema.js';
import {
  createBranch,
  createBullion,
  deleteBranch,
  deleteBranchBullion,
  getBranch,
  listBranches,
  listBullions,
  listSilverStocks,
  transferBullions,
  updateBranch,
  updateSilverStock,
} from './branches.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(listBranches));
router.get('/:id', validate(paramIdSchema, 'params'), asyncHandler(getBranch));

router.get('/:id/silver-stocks', requireBranchAccess('id'), validate(paramIdSchema, 'params'), asyncHandler(listSilverStocks));

router.get('/:id/bullions', requireBranchAccess('id'), validate(paramIdSchema, 'params'), asyncHandler(listBullions));
router.post('/:id/bullions', requireAdmin, validate(paramIdSchema, 'params'), asyncHandler(createBullion));
router.post('/:id/bullions/transfer', requireAdmin, validate(paramIdSchema, 'params'), asyncHandler(transferBullions));
router.delete('/:id/bullions/:bullionId', requireAdmin, validate(paramBullionIdSchema, 'params'), asyncHandler(deleteBranchBullion));
router.patch(
  '/:id/silver-stocks/:type',
  requireAdmin,
  validate(silverStockParamsSchema, 'params'),
  validate(updateSilverStockSchema),
  asyncHandler(updateSilverStock),
);

router.post('/', requireAdmin, validate(createBranchSchema), asyncHandler(createBranch));
router.patch('/:id', requireAdmin, validate(paramIdSchema, 'params'), validate(updateBranchSchema), asyncHandler(updateBranch));
router.delete('/:id', requireAdmin, validate(paramIdSchema, 'params'), asyncHandler(deleteBranch));

export default router;