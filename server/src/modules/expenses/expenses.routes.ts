import { Router } from 'express';
import { requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { createExpenseSchema, listExpensesQuerySchema } from './expenses.schema.js';
import { createExpense, deleteExpense, listExpenses } from './expenses.controller.js';

const router = Router();

router.use(requireAuth);

router.post('/:id/expenses', requireBranchAccess('id'), validate(createExpenseSchema), asyncHandler(createExpense));
router.get('/:id/expenses', requireBranchAccess('id'), validate(listExpensesQuerySchema, 'query'), asyncHandler(listExpenses));
router.delete('/:id/expenses/:expenseId', requireBranchAccess('id'), asyncHandler(deleteExpense));

export default router;