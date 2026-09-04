import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  createCategorySchema,
  createItemTypeSchema,
  createBullionTypeSchema,
  paramCategorySchema,
  paramTypeSchema,
  paramBullionTypeSchema,
  updateBullionTypeSchema,
  updateCategorySchema,
} from './catalog.schema.js';
import {
  createCategory,
  createItemType,
  createBullionType,
  deleteBullionType,
  deleteCategory,
  deleteItemType,
  listBullionTypes,
  listCategories,
  listItemTypes,
  updateBullionType,
  updateCategory,
} from './catalog.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/types', asyncHandler(listItemTypes));
router.get('/categories', asyncHandler(listCategories));
router.get('/bullion-types', asyncHandler(listBullionTypes));

router.post('/types', requireAdmin, validate(createItemTypeSchema), asyncHandler(createItemType));
router.post('/bullion-types', requireAdmin, validate(createBullionTypeSchema), asyncHandler(createBullionType));
router.delete('/types/:typeId', requireAdmin, validate(paramTypeSchema, 'params'), asyncHandler(deleteItemType));
router.delete('/bullion-types/:bullionTypeId', requireAdmin, validate(paramBullionTypeSchema, 'params'), asyncHandler(deleteBullionType));
router.patch('/bullion-types/:bullionTypeId', requireAdmin, validate(paramBullionTypeSchema, 'params'), validate(updateBullionTypeSchema), asyncHandler(updateBullionType));

router.post('/categories', requireAdmin, validate(createCategorySchema), asyncHandler(createCategory));
router.patch('/categories/:categoryId', requireAdmin, validate(paramCategorySchema, 'params'), validate(updateCategorySchema), asyncHandler(updateCategory));
router.delete('/categories/:categoryId', requireAdmin, validate(paramCategorySchema, 'params'), asyncHandler(deleteCategory));

export default router;