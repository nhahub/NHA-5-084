import { z } from 'zod';

export const dateRangeSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type DateRangeQuery = z.infer<typeof dateRangeSchema>;