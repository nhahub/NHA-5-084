import { Router } from 'express';
import { requireAdmin, requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  conversionSchema,
  distributeUnallocatedSchema,
  editMovementSchema,
  manualAdjustSchema,
  movementsListSchema,
  paramMovementSchema,
  transferSchema,
} from './silverops.schema.js';
import {
  convertSilver,
  distributeUnallocated,
  editManualMovement,
  getGlobalAvgPrice,
  listCaratGrams,
  listCategoryGrams,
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

// توزيع رصيد «بدون عيار / بدون صنف» على أصناف بعيارات — أدمن فقط
router.post('/:id/silver/distribute-unallocated', requireBranchAccess('id'), requireAdmin, validate(distributeUnallocatedSchema), asyncHandler(distributeUnallocated));

// تعديل حركة يدوية (MANUAL) — أدمن فقط
router.patch('/:id/silver/movements/:movementId', requireBranchAccess('id'), requireAdmin, validate(editMovementSchema), validate(paramMovementSchema, 'params'), asyncHandler(editManualMovement));

// سجل حركات الفضة
router.get('/:id/silver/movements', requireBranchAccess('id'), validate(movementsListSchema, 'query'), asyncHandler(listMovements));

// أرصدة الأصناف (الجرامات لكل صنف داخل كل نوع فضة)
router.get('/:id/silver/category-grams', requireBranchAccess('id'), asyncHandler(listCategoryGrams));

// أرصدة العيارات (توزيع رصيد كل نوع على العيارات وأصنافها)
router.get('/:id/silver/carat-grams', requireBranchAccess('id'), asyncHandler(listCaratGrams));

// متوسط سعر الجرام الموحّد لكل الفروع
router.get('/silver/avg-price', asyncHandler(getGlobalAvgPrice));

export default router;