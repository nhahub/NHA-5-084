import { Router } from 'express';
import { requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  createScrapDeliverySchema,
  createScrapPurchaseSchema,
  listScrapSchema,
  paramIdSchema,
} from './scrap.schema.js';
import {
  avgCostByType,
  avgCostsByCategory,
  createScrapDelivery,
  createScrapPurchase,
  listScrapDeliveries,
  listScrapPurchases,
  previewDelivery,
} from './scrap.controller.js';

const router = Router();

router.use(requireAuth);

// معاينة الربح قبل التأكيد
router.get('/:id/scrap-deliveries/preview', requireBranchAccess('id'), validate(paramIdSchema, 'params'), asyncHandler(previewDelivery));

// متوسط تكلفة الغرام لصنف الرصيد — لحساب الربح المبدئي
router.get('/:id/scrap-deliveries/avg-cost', requireBranchAccess('id'), asyncHandler(avgCostByType));

// متوسطات التكلفة لكل الأنواع (رجالي/حريمي/كسر) — لعرض الربح المتوقع أثناء إدخال البيعة
router.get('/:id/silver/avg-costs', requireBranchAccess('id'), asyncHandler(avgCostsByCategory));

// شراء كسر من العملاء (دفع صادر)
router.post('/:id/scrap-purchases', requireBranchAccess('id'), validate(createScrapPurchaseSchema), asyncHandler(createScrapPurchase));
router.get('/:id/scrap-purchases', requireBranchAccess('id'), validate(listScrapSchema, 'query'), asyncHandler(listScrapPurchases));

// تسليم فضة لتاجر (دفع وارد)
router.post('/:id/scrap-deliveries', requireBranchAccess('id'), validate(createScrapDeliverySchema), asyncHandler(createScrapDelivery));
router.get('/:id/scrap-deliveries', requireBranchAccess('id'), validate(listScrapSchema, 'query'), asyncHandler(listScrapDeliveries));

export default router;