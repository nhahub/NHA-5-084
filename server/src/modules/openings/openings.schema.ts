import { z } from 'zod';

/** استعلام تقرير الوزن الافتتاحي الشهري */
export const monthlyOpeningQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2200).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  /** آخر يوم معروض (YYYY-MM-DD) — افتراضيًا اليوم/آخر الشهر */
  asOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح — الصيغة YYYY-MM-DD')
    .optional(),
  /** إظهار الحركات الداخلية (تحويل/تحويل نوع/توزيع) التي لا تغيّر الإجمالي */
  includeInternal: z
    .enum(['0', '1', 'true', 'false'])
    .optional()
    .transform((v) => v === '1' || v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export type MonthlyOpeningQueryInput = z.infer<typeof monthlyOpeningQuerySchema>;
