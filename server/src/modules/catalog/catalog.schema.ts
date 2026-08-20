import { z } from 'zod';

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(2, 'الاسم مطلوب').max(100),
    categoryType: z.enum(['ITEM', 'WORKSHOP']),
    typeId: z.number().int().positive().optional(),
    soldByWeight: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.categoryType === 'ITEM' && !data.typeId) {
      ctx.addIssue({
        code: 'custom',
        path: ['typeId'],
        message: 'نوع الفئة مطلوب لأصناف الفضة',
      });
    }
    if (data.categoryType === 'WORKSHOP' && data.typeId) {
      ctx.addIssue({
        code: 'custom',
        path: ['typeId'],
        message: 'أعمال الورشة لا تحتاج نوعاً',
      });
    }
  });

export const updateCategorySchema = z.object({
  name: z.string().trim().min(2, 'الاسم مطلوب').max(100),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;