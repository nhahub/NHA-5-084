import { z } from 'zod';

const grams = z.number().min(0).max(1_000_000);

export const updateSilverSchema = z
  .object({
    menGrams: grams.optional(),
    womenGrams: grams.optional(),
    kasrGrams: grams.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'أدخل قيمة واحدة على الأقل' });

export const silverTransferItemSchema = z.object({
  type: z.enum(['MEN', 'WOMEN', 'KASR']),
  weightGrams: z.number().positive('وزن النقل مطلوب'),
});

export const silverTransferSchema = z.object({
  toBranchId: z.number().int().positive('اختر الفرع الوجهة'),
  items: z.array(silverTransferItemSchema).min(1, 'أضف صنفاً واحداً على الأقل'),
});

export const silverLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const silverPurchaseSchema = z.object({
  type: z.enum(['MEN', 'WOMEN', 'KASR']),
  weightGrams: z.number().positive('أدخل الوزن المضاف'),
  pricePerGram: z.number().min(0, 'أدخل سعر الجرام'),
  note: z.string().max(255).optional(),
});

// تحويل كسر → حريمي/رجالي: الادمن يدخل سعر الجرام للطرفين، ويُسجل سعر الهدف
// كعملية شراء تندرج في حساب متوسط كل نوع بمفرده وكلاهما معاً
export const convertSilverSchema = z.object({
  weightGrams: z.number().positive('أدخل وزن التحويل'),
  toType: z.enum(['MEN', 'WOMEN'], { message: 'اختر نوع التحويل' }),
  pricePerGramKasr: z.number().min(0, 'أدخل سعر جرام الكسر'),
  pricePerGramTarget: z.number().min(0, 'أدخل سعر جرام الهدف'),
  note: z.string().max(255).optional(),
});

export type UpdateSilverInput = z.infer<typeof updateSilverSchema>;
export type SilverTransferInput = z.infer<typeof silverTransferSchema>;
export type SilverPurchaseInput = z.infer<typeof silverPurchaseSchema>;
export type ConvertSilverInput = z.infer<typeof convertSilverSchema>;
