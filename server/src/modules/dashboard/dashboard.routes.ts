import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { dashboardQuerySchema, salesTrendQuerySchema } from './dashboard.schema.js';
import { getDashboardSummary, getSalesTrend } from './dashboard.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/summary', validate(dashboardQuerySchema, 'query'), asyncHandler(getDashboardSummary));
router.get('/trend', validate(salesTrendQuerySchema, 'query'), asyncHandler(getSalesTrend));

export default router;