import { Router } from 'express';
import { requireAdmin, requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  conversionSchema,
  manualAdjustSchema,
  movementsListSchema,
  transferSchema,
} from './silverops.schema.js';
import {
  convertSilver,
  getGlobalAvgPrice,
  listMovements,
  manualAdjust,
  transferSilver,
} from './silverops.controller.js';

const router = Router();

router.use(requireAuth);

// تحويل فضة بين فرعين — أدمن فقط
router.post('/:id/silver/transfer', requireBranchAccess('id'), requireAdmin, validate(transferSchema), asyncHandler(transferSilver));

// تحويل كسر → نوع هدف داخل الفرع — أدمن فقط
router.post('/:id/silver/convert', requireBranchAccess('id'), requireAdmin, validate(conversionSchema), asyncHandler(convertSilver));

// تسوية إدارية موقعة (MANUAL) — أدمن فقط
router.post('/:id/silver/adjust', requireBranchAccess('id'), requireAdmin, validate(manualAdjustSchema), asyncHandler(manualAdjust));

// سجل حركات الفضة
router.get('/:id/silver/movements', requireBranchAccess('id'), validate(movementsListSchema, 'query'), asyncHandler(listMovements));

// متوسط سعر الجرام الموحّد لكل الفروع
router.get('/silver/avg-price', asyncHandler(getGlobalAvgPrice));

export default router;