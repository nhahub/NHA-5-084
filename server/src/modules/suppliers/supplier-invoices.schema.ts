import { z } from 'zod';

const payMethod = z.enum(['EGP', 'USD', 'SILVER']);

/** دفعة مورد مع حقولها الشرطية حسب الطريقة */
export const supplierPaymentInput = z
  .object({
    method: payMethod,
    amount: z.number().positive('مبلغ الدفعة مطلوب'),
    silverType: z.enum(['MEN', 'WOMEN', 'SCRAP', 'BULLION']).optional(),
    usdRate: z.number().positive().optional(),
    silverPricePerGram: z.number().positive().optional(),
    note: z.string().max(255).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.method === 'USD' && !v.usdRate) {
      ctx.addIssue({ code: 'custom', path: ['usdRate'], message: 'سعر الدولار مطلوب للدفع بالدولار' });
    }
    if (v.method === 'SILVER') {
      if (!v.silverType) ctx.addIssue({ code: 'custom', path: ['silverType'], message: 'نوع الفضة مطلوب' });
      if (!v.silverPricePerGram) {
        ctx.addIssue({ code: 'custom', path: ['silverPricePerGram'], message: 'سعر جرام الفضة مطلوب' });
      }
    }
  });

export const createInvoiceSchema = z.object({
  branchId: z.number().int().positive(),
  items: z
    .array(
      z.object({
        silverType: z.enum(['MEN', 'WOMEN']),
        weightGrams: z.number().positive('الوزن مطلوب'),
        pricePerGram: z.number().min(0),
      }),
    )
    .min(1, 'أضف سطر استلام واحد على الأقل'),
  /** تقسيم الدفعات المتفق عليه — نصيب كل طريقة بوحدتها الأصلية */
  terms: z
    .array(z.object({ method: payMethod, amount: z.number().positive() }))
    .min(1, 'حدد تقسيم الدفعات'),
  /** مقدم فوري عند إنشاء الفاتورة */
  advance: supplierPaymentInput.optional().nullable(),
  /** دفعات فورية إضافية وقت الإنشاء */
  payments: z.array(supplierPaymentInput).default([]),
  note: z.string().max(255).optional().nullable(),
});

export const addInvoicePaymentsSchema = z.object({
  payments: z.array(supplierPaymentInput).min(1, 'أضف دفعة واحدة على الأقل'),
});

export const listInvoicesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  branchId: z.coerce.number().int().positive().optional(),
});

export const paramInvoiceSchema = z.object({
  invoiceId: z.coerce.number().int().positive(),
});

export const paramSupplierWithInvoiceSchema = z.object({
  id: z.coerce.number().int().positive(),
  invoiceId: z.coerce.number().int().positive(),
});

export type SupplierPaymentInput = z.infer<typeof supplierPaymentInput>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;