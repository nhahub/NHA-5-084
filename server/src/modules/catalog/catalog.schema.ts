import { z } from 'zod';

export const createCategorySchema = z.object({
  name: z.string().min(2, 'اسم الصنف مطلوب').max(100),
  typeId: z.number().int().positive(),
  soldByWeight: z.boolean().default(true),
});

export const updateCategorySchema = z.object({
  name: z.string().min(2).max(100).optional(),
  soldByWeight: z.boolean().optional(),
});

export const paramCategorySchema = z.object({
  categoryId: z.coerce.number().int().positive(),
});

export const createItemTypeSchema = z.object({
  name: z.string().min(2, 'اسم النوع مطلوب').max(50),
  slug: z.string().min(2).max(50).regex(/^[a-z]+$/, 'الرمز يجب أن يكون حروف لاتينية صغيرة فقط'),
});

export const paramTypeSchema = z.object({
  typeId: z.coerce.number().int().positive(),
});

export const createBullionTypeSchema = z.object({
  name: z.string().min(2, 'اسم نوع السبائك مطلوب').max(50),
});

export const updateBullionTypeSchema = z.object({
  name: z.string().min(2).max(50),
});

export const paramBullionTypeSchema = z.object({
  bullionTypeId: z.coerce.number().int().positive(),
});