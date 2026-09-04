import { z } from 'zod';

export const dateRangeSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  branchId: z.coerce.number().int().positive().optional(),
  granularity: z.enum(['year', 'month', 'day']).optional(),
});

export type DateRangeQuery = z.infer<typeof dateRangeSchema>;