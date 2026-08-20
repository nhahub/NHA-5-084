import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  assignBranchesSchema,
  listUsersSchema,
  paramIdSchema,
  updateUserSchema,
} from './users.schema.js';
import {
  assignBranches,
  deleteUser,
  getUser,
  listUsers,
  removeBranch,
  updateUser,
} from './users.controller.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/', validate(listUsersSchema, 'query'), asyncHandler(listUsers));
router.get('/:id', validate(paramIdSchema, 'params'), asyncHandler(getUser));
router.patch('/:id', validate(paramIdSchema, 'params'), validate(updateUserSchema), asyncHandler(updateUser));
router.delete('/:id', validate(paramIdSchema, 'params'), asyncHandler(deleteUser));
router.put('/:id/branches', validate(paramIdSchema, 'params'), validate(assignBranchesSchema), asyncHandler(assignBranches));
router.delete('/:id/branches/:branchId', validate(paramIdSchema, 'params'), asyncHandler(removeBranch));

export default router;