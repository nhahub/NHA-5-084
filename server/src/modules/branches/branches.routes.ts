import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { createBranchSchema, paramIdSchema, updateBranchSchema } from './branches.schema.js';
import {
  createBranch,
  deleteBranch,
  getBranch,
  listBranches,
  updateBranch,
} from './branches.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(listBranches));
router.get('/:id', validate(paramIdSchema, 'params'), asyncHandler(getBranch));

router.post('/', requireAdmin, validate(createBranchSchema), asyncHandler(createBranch));
router.patch('/:id', requireAdmin, validate(paramIdSchema, 'params'), validate(updateBranchSchema), asyncHandler(updateBranch));
router.delete('/:id', requireAdmin, validate(paramIdSchema, 'params'), asyncHandler(deleteBranch));

export default router;