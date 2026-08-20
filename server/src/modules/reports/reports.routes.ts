import { Router } from 'express';
import { requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { summaryQuerySchema, profitQuerySchema, detailedQuerySchema } from './reports.schema.js';
import { getProfit, getSummary, getDetailedReport } from './reports.controller.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/:id/reports/summary',
  requireBranchAccess('id'),
  validate(summaryQuerySchema, 'query'),
  asyncHandler(getSummary),
);

router.get(
  '/:id/reports/profit',
  requireBranchAccess('id'),
  validate(profitQuerySchema, 'query'),
  asyncHandler(getProfit),
);

router.get(
  '/:id/reports/detailed',
  requireBranchAccess('id'),
  validate(detailedQuerySchema, 'query'),
  asyncHandler(getDetailedReport),
);

export default router;