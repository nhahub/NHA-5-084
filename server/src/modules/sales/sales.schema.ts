import { z } from 'zod';
import { SaleStatus, SilverType } from '../../lib/prisma.js';

const bullionInput = z.object({
  bullionTypeId: z.number().int().positive('نوع السبيكة مطلوب'),
  weightPerBullion: z.number().positive('وزن السبيكة مطلوب'),
});

export const createSaleSchema = z
  .object({
    status: z.enum(['COMPLETED', 'RESERVED']).default('COMPLETED'),
    items: z
      .array(
        z.object({
          categoryId: z.number().int().positive().optional().nullable(),
          itemName: z.string().min(1).max(100),
          itemType: z.nativeEnum(SilverType).optional().nullable(),
          quantity: z.number().int().positive(),
          /** العيار كما أُدخل — عند وجوده يُحسب المحيَّف = الخام × عيار ÷ 925 */
          carat: z.number().min(100).max(999).optional().nullable(),
          /** الوزن الخام للسطر (قبل التحييف) — إلزامي للأصناف الموزونة، صفر لأعمال الورشة */
          weightGrams: z.number().min(0).optional().nullable(),
          unitPrice: z.number().positive(),
          /** سعر الجرام الصريح للأصناف الموزونة — إن لم يُرسل يُشتق من unitPrice ÷ الوزن */
          pricePerGram: z.coerce.number().min(0).optional().nullable(),
          /** السعر الإجمالي للسطر كما أدخله المستخدم — إن وُجد فهو المرجع ولا يُعاد حسابه من الوزن×سعر الجرام */
          price: z.coerce.number().min(0).optional().nullable(),
          /** تكلفة القطعة وقت البيع — إلزامي للبيع بالقطعة (itemType + وزن صفر) */
          costPrice: z.number().min(0).optional().nullable(),
          workshopShare: z.number().min(0).optional().nullable(),
          /** بيانات السبائك — إلزامي عندما itemType=BULLION */
          bullion: bullionInput.optional(),
        }),
      )
      .min(1, 'يجب إضافة صنف واحد على الأقل'),
    payments: z
      .array(
        z.object({
          paymentMethod: z.enum(['CASH', 'CARD', 'WALLET', 'TRANSFER']),
          amount: z.number().min(0),
        }),
      )
      .default([]),
    note: z.string().max(255).optional().nullable(),
    customerName: z.string().max(100).optional().nullable(),
    customerPhone: z.string().max(30).optional().nullable(),
    reservationNote: z.string().max(255).optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.status === 'COMPLETED' && v.payments.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['payments'],
        message: 'يجب تحديد طريقة دفع واحدة على الأقل',
      });
    }
    for (const [i, it] of v.items.entries()) {
      const isBullion = it.itemType === SilverType.BULLION;
      if (isBullion && !it.bullion) {
        ctx.addIssue({ code: 'custom', path: ['items', i, 'bullion'], message: 'بيانات السبيكة مطلوبة' });
      }
      if (!isBullion && it.itemType && !it.costPrice && !(it.weightGrams ?? 0 > 0)) {
        ctx.addIssue({ code: 'custom', path: ['items', i, 'weightGrams'], message: 'الوزن بالجرام مطلوب للصنف الموزون — أو حدد تكلفة القطعة للبيع بالقطعة' });
      }
      if (
        !isBullion &&
        !it.itemType &&
        it.workshopShare != null &&
        it.workshopShare >= it.unitPrice * it.quantity
      ) {
        ctx.addIssue({ code: 'custom', path: ['items', i, 'workshopShare'], message: 'نصيب الورشة أكبر من سعر العمل' });
      }
    }
  });

export const completeReservationSchema = z.object({
  paymentMethod: z.enum(['CASH', 'CARD', 'WALLET', 'TRANSFER']).default('CASH'),
  note: z.string().max(255).optional(),
});

export const updateSaleSchema = z.object({
  note: z.string().max(255).optional().nullable(),
  paidAmount: z.number().min(0).optional().nullable(),
  customerName: z.string().max(100).optional().nullable(),
  customerPhone: z.string().max(30).optional().nullable(),
  reservationNote: z.string().max(255).optional().nullable(),
  editReason: z.string().max(255).optional().nullable(),
  paymentMethods: z.array(z.enum(['CASH', 'CARD', 'WALLET', 'TRANSFER'])).optional(),
  items: z
    .array(
      z.object({
        id: z.number().int().positive().optional(),
        categoryId: z.number().int().positive().optional().nullable(),
        itemType: z.nativeEnum(SilverType).optional().nullable(),
        carat: z.coerce.number().min(100).max(999).optional().nullable(),
        originalGrams: z.coerce.number().min(0).optional().nullable(),
        weightGrams: z.coerce.number().min(0).optional(),
        pricePerGram: z.coerce.number().min(0).optional(),
        price: z.coerce.number().min(0).optional(),
        quantity: z.coerce.number().int().positive().optional(),
        /** بيانات السبيكة — عند إرسالها يُعالج السطر كسبيكة (وإن اختلف عن النوع السابق يُحوَّل) */
        bullion: bullionInput.optional().nullable(),
        costPrice: z.coerce.number().min(0).optional().nullable(),
        workshopShare: z.coerce.number().min(0).optional().nullable(),
      }),
    )
    .optional(),
});

export const returnReasonSchema = z.object({
  reason: z.string().max(255).optional().nullable().default(''),
});

export const listSalesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().optional(),
  to: z.string().optional(),
  status: z.nativeEnum(SaleStatus).optional(),
  /** قائمة الحجوزات فقط */
  reservedOnly: z.coerce.boolean().optional(),
  /** قائمة المرتجعات الجزئية والكاملة */
  hasReturns: z.coerce.boolean().optional(),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const paramSaleIdSchema = z.object({
  id: z.coerce.number().int().positive(),
  saleId: z.coerce.number().int().positive(),
});

export const paramSaleItemSchema = z.object({
  id: z.coerce.number().int().positive(),
  saleId: z.coerce.number().int().positive(),
  itemId: z.coerce.number().int().positive(),
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type CompleteReservationInput = z.infer<typeof completeReservationSchema>;
export type ListSalesQuery = z.infer<typeof listSalesSchema>;