import { z } from 'zod';

export const createBranchSchema = z.object({
  name: z.string().min(2, 'اسم الفرع مطلوب').max(100),
  address: z.string().max(255).optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  branchOrder: z.number().int().min(0).optional(),
});

export const updateBranchSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    address: z.string().max(255).optional().nullable(),
    phone: z.string().max(30).optional().nullable(),
    branchOrder: z.number().int().min(0).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'لا توجد بيانات للتعديل' });

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const paramBullionIdSchema = z.object({
  id: z.coerce.number().int().positive(),
  bullionId: z.coerce.number().int().positive(),
});

export const silverStockParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  type: z.enum(['MEN', 'WOMEN', 'SCRAP']),
});

export const updateSilverStockSchema = z
  .object({
    currentGrams: z.number().min(0, 'الرصيد لا يمكن أن يكون سالباً').optional(),
    minStockGrams: z.number().min(0).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'لا توجد بيانات للتعديل' });

export type CreateBranchInput = z.infer<typeof createBranchSchema>;