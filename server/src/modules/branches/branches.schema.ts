import { z } from 'zod';

export const createBranchSchema = z.object({
  name: z.string().min(2, 'اسم الفرع مطلوب').max(100),
});

export const updateBranchSchema = z.object({
  name: z.string().min(2).max(100),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type CreateBranchInput = z.infer<typeof createBranchSchema>;