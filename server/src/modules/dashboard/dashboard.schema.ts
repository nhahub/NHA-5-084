import { z } from 'zod';

export const dashboardQuerySchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const salesTrendQuerySchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  granularity: z.enum(['year', 'month', 'day']).default('month').optional(),
});