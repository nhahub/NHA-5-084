import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  createGoalTypeSchema,
  paramGoalTypeSchema,
  updateGoalTypeSchema,
} from './goal-types.schema.js';
import {
  createGoalType,
  deleteGoalType,
  listGoalTypes,
  updateGoalType,
} from './goal-types.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(listGoalTypes));

router.post('/', requireAdmin, validate(createGoalTypeSchema), asyncHandler(createGoalType));
router.patch('/:goalTypeId', requireAdmin, validate(paramGoalTypeSchema, 'params'), validate(updateGoalTypeSchema), asyncHandler(updateGoalType));
router.delete('/:goalTypeId', requireAdmin, validate(paramGoalTypeSchema, 'params'), asyncHandler(deleteGoalType));

export default router;