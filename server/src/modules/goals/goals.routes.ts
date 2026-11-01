import { Router } from 'express';
import { requireAuth, requireAdmin, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  addPaymentSchema,
  createGoalSchema,
  paramGoalIdSchema,
  paramIdSchema,
  paramPaymentIdSchema,
  updateGoalSchema,
  updatePaymentSchema,
} from './goals.schema.js';
import {
  addPayment,
  archiveGoal,
  createGoal,
  deletePayment,
  getHistory,
  listGoalPayments,
  listGoals,
  updateGoal,
  updatePayment,
} from './goals.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/:id/goals', requireBranchAccess('id'), asyncHandler(listGoals));
router.get('/:id/goals/history', requireBranchAccess('id'), validate(paramIdSchema, 'params'), asyncHandler(getHistory));

router.post('/:id/goals', requireBranchAccess('id'), requireAdmin, validate(createGoalSchema), asyncHandler(createGoal));
router.patch('/:id/goals/:goalId', requireBranchAccess('id'), requireAdmin, validate(updateGoalSchema), validate(paramGoalIdSchema, 'params'), asyncHandler(updateGoal));
router.delete('/:id/goals/:goalId', requireBranchAccess('id'), requireAdmin, validate(paramGoalIdSchema, 'params'), asyncHandler(archiveGoal));
router.post('/:id/goals/:goalId/payments', requireBranchAccess('id'), requireAdmin, validate(addPaymentSchema), validate(paramGoalIdSchema, 'params'), asyncHandler(addPayment));
router.get('/:id/goals/:goalId/payments', requireBranchAccess('id'), validate(paramGoalIdSchema, 'params'), asyncHandler(listGoalPayments));
router.patch('/:id/goals/:goalId/payments/:paymentId', requireBranchAccess('id'), requireAdmin, validate(updatePaymentSchema), validate(paramPaymentIdSchema, 'params'), asyncHandler(updatePayment));
router.delete('/:id/goals/:goalId/payments/:paymentId', requireBranchAccess('id'), requireAdmin, validate(paramPaymentIdSchema, 'params'), asyncHandler(deletePayment));

export default router;