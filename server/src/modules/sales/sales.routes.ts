import { Router } from 'express';
import { requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  completeReservationSchema,
  createSaleSchema,
  editSaleSchema,
  listReservationsQuerySchema,
  listReturnsQuerySchema,
  listSalesQuerySchema,
  returnSaleSchema,
} from './sales.schema.js';
import {
  completeReservation,
  createSale,
  editSale,
  listReservations,
  listReturns,
  listSales,
  returnSale,
  returnSaleItem,
} from './sales.controller.js';

const router = Router();

router.use(requireAuth);

router.post('/:id/sales', requireBranchAccess('id'), validate(createSaleSchema), asyncHandler(createSale));
router.get('/:id/sales', requireBranchAccess('id'), validate(listSalesQuerySchema, 'query'), asyncHandler(listSales));
router.patch(
  '/:id/sales/:saleId',
  requireBranchAccess('id'),
  validate(editSaleSchema),
  asyncHandler(editSale),
);
router.get('/:id/reservations', requireBranchAccess('id'), validate(listReservationsQuerySchema, 'query'), asyncHandler(listReservations));
router.get('/:id/returns', requireBranchAccess('id'), validate(listReturnsQuerySchema, 'query'), asyncHandler(listReturns));
router.post(
  '/:id/sales/:saleId/complete',
  requireBranchAccess('id'),
  validate(completeReservationSchema),
  asyncHandler(completeReservation),
);
router.post(
  '/:id/sales/:saleId/return',
  requireBranchAccess('id'),
  validate(returnSaleSchema),
  asyncHandler(returnSale),
);
router.post(
  '/:id/sales/:saleId/items/:itemId/return',
  requireBranchAccess('id'),
  validate(returnSaleSchema),
  asyncHandler(returnSaleItem),
);

export default router;