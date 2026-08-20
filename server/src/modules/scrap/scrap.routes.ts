import { Router } from 'express';
import { requireAuth, requireBranchAccess } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  createScrapDeliverySchema,
  createScrapPurchaseSchema,
  listScrapDeliveriesQuerySchema,
  listScrapPurchasesQuerySchema,
} from './scrap.schema.js';
import {
  createScrapDelivery,
  createScrapPurchase,
  getScrapAvgCost,
  listScrapDeliveries,
  listScrapPurchases,
} from './scrap.controller.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/:id/scrap-purchases',
  requireBranchAccess('id'),
  validate(createScrapPurchaseSchema),
  asyncHandler(createScrapPurchase),
);
router.get(
  '/:id/scrap-purchases',
  requireBranchAccess('id'),
  validate(listScrapPurchasesQuerySchema, 'query'),
  asyncHandler(listScrapPurchases),
);
router.post(
  '/:id/scrap-deliveries',
  requireBranchAccess('id'),
  validate(createScrapDeliverySchema),
  asyncHandler(createScrapDelivery),
);
router.get(
  '/:id/scrap-deliveries',
  requireBranchAccess('id'),
  validate(listScrapDeliveriesQuerySchema, 'query'),
  asyncHandler(listScrapDeliveries),
);
router.get(
  '/:id/scrap-deliveries/avg-cost',
  requireBranchAccess('id'),
  asyncHandler(getScrapAvgCost),
);

export default router;