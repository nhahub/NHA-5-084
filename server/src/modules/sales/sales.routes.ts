import { Router } from 'express';
import { requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  completeReservationSchema,
  createSaleSchema,
  listSalesSchema,
  paramSaleItemSchema,
  paramSaleIdSchema,
  returnReasonSchema,
  updateSaleSchema,
} from './sales.schema.js';
import {
  completeReservation,
  createSale,
  getSale,
  listSales,
  returnSale,
  returnSaleItem,
  updateSale,
} from './sales.controller.js';

const router = Router();

router.use(requireAuth);

router.post('/:id/sales', requireBranchAccess('id'), validate(createSaleSchema), asyncHandler(createSale));
router.get('/:id/sales', requireBranchAccess('id'), validate(listSalesSchema, 'query'), asyncHandler(listSales));
router.get('/:id/sales/:saleId', requireBranchAccess('id'), validate(paramSaleIdSchema, 'params'), asyncHandler(getSale));
router.patch('/:id/sales/:saleId', requireBranchAccess('id'), validate(paramSaleIdSchema, 'params'), validate(updateSaleSchema), asyncHandler(updateSale));

// إتمام حجز — تسديد المتبقي وتحويل الحالة إلى COMPLETED
router.post(
  '/:id/sales/:saleId/complete',
  requireBranchAccess('id'),
  validate(paramSaleIdSchema, 'params'),
  validate(completeReservationSchema),
  asyncHandler(completeReservation),
);

// إرجاع نهائي كامل
router.post(
  '/:id/sales/:saleId/return',
  requireBranchAccess('id'),
  validate(paramSaleIdSchema, 'params'),
  validate(returnReasonSchema),
  asyncHandler(returnSale),
);

// إرجاع صنف واحد داخل الفاتورة
router.post(
  '/:id/sales/:saleId/items/:itemId/return',
  requireBranchAccess('id'),
  validate(paramSaleItemSchema, 'params'),
  validate(returnReasonSchema),
  asyncHandler(returnSaleItem),
);

export default router;