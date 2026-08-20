import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { createCategorySchema, updateCategorySchema } from './catalog.schema.js';
import { createCategory, deleteCategory, listCategories, listTypes, updateCategory } from './catalog.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/types', asyncHandler(listTypes));
router.get('/categories', asyncHandler(listCategories));
router.post('/categories', requireAdmin, validate(createCategorySchema), asyncHandler(createCategory));
router.patch('/categories/:categoryId', requireAdmin, validate(updateCategorySchema), asyncHandler(updateCategory));
router.delete('/categories/:categoryId', requireAdmin, asyncHandler(deleteCategory));

export default router;