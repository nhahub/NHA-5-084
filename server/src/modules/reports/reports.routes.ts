import { Router } from 'express';
import { requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { dateRangeSchema } from './reports.schema.js';
import { getDetailedReport, getRevenueByCategory, getSummary } from './reports.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/:id/reports/summary', requireBranchAccess('id'), validate(dateRangeSchema, 'query'), asyncHandler(getSummary));
router.get('/:id/reports/profit', requireBranchAccess('id'), validate(dateRangeSchema, 'query'), asyncHandler(getRevenueByCategory));
router.get('/:id/reports/detailed', requireBranchAccess('id'), validate(dateRangeSchema, 'query'), asyncHandler(getDetailedReport));

export default router;