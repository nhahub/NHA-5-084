import { z } from 'zod';

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1, 'اسم المورد مطلوب').max(100),
  phone: z.string().max(30).optional().nullable(),
  address: z.string().max(255).optional().nullable(),
});

export const updateSupplierSchema = z
  .object({
    name: z.string().trim().min(1, 'اسم المورد مطلوب').max(100).optional(),
    phone: z.string().max(30).optional().nullable(),
    address: z.string().max(255).optional().nullable(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'أدخل قيمة واحدة على الأقل' });

export const supplierPaymentSchema = z
  .object({
    method: z.enum(['EGP', 'USD', 'SILVER']),
    amount: z.number().positive('المبلغ أو الوزن مطلوب'),
    silverType: z.enum(['MEN', 'WOMEN', 'KASR']).optional().nullable(),
    usdRate: z.number().positive('سعر الدولار مطلوب').optional().nullable(),
    silverPricePerGram: z.number().positive('سعر جرام الفضة مطلوب').optional().nullable(),
    note: z.string().max(255).optional().nullable(),
  })
  .refine((v) => (v.method === 'USD' ? Boolean(v.usdRate) : true), {
    message: 'أدخل سعر الدولار',
    path: ['usdRate'],
  })
  .refine((v) => (v.method === 'SILVER' ? Boolean(v.silverPricePerGram) : true), {
    message: 'أدخل سعر جرام الفضة',
    path: ['silverPricePerGram'],
  });

export const invoiceItemSchema = z.object({
  systemTypeId: z.number().int().positive('اختر نوع الفضة'),
  weightGrams: z.number().positive('وزن الصنف مطلوب'),
  pricePerGram: z.number().min(0, 'سعر الجرام غير صحيح').optional().default(0),
});

// تقسيم الدفعات — كيف سيتم سداد المتبقي من الفاتورة (مثلاً 5000 جنيه + 50 دولار + 20 جرام فضة).
// amount بوحدته الخاصة: جنيه / دولار / جرام. الأسعار (دولار / جرام / نوع الرصيد) تُحدد فقط وقت الدفع الفعلي.
export const supplierTermSchema = z.object({
  method: z.enum(['EGP', 'USD', 'SILVER']),
  amount: z.number().positive('المبلغ أو الوزن مطلوب'),
});

export const createInvoiceSchema = z.object({
  branchId: z.number().int().positive('اختر الفرع'),
  items: z.array(invoiceItemSchema).min(1, 'أضف صنفاً واحداً على الأقل'),
  advance: supplierPaymentSchema.optional().nullable(),
  payments: z.array(supplierPaymentSchema).optional().default([]),
  terms: z.preprocess(
    (v) => (v === undefined ? [] : v),
    z.array(supplierTermSchema).min(1, 'أضف طريقة سداد واحدة على الأقل'),
  ),
  note: z.string().max(255).optional().nullable(),
});

export const addPaymentSchema = z.object({
  payments: z.array(supplierPaymentSchema).min(1, 'أضف دفعة واحدة على الأقل'),
});

export const listInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type AddPaymentInput = z.infer<typeof addPaymentSchema>;
