import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { monthlyOpeningQuerySchema } from './openings.schema.js';
import { getMonthlyOpening } from './openings.controller.js';

const router = Router();

router.use(requireAuth, requireAdmin);

// الوزن الافتتاحي الشهري (إجمالي النظام عبر كل الفروع) + سجل الحركات
router.get('/', validate(monthlyOpeningQuerySchema, 'query'), asyncHandler(getMonthlyOpening));

export default router;
