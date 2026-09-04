import { z } from 'zod';
import { phoneSchema } from '../../lib/phone.js';

export const createSupplierSchema = z.object({
  name: z.string().min(2, 'اسم المورد مطلوب').max(100),
  phone: phoneSchema.nullable().optional(),
  address: z.string().max(255).optional().nullable(),
  branchId: z.number().int().positive(),
});

export const updateSupplierSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    phone: phoneSchema.optional(),
    address: z.string().max(255).optional().nullable(),
    branchId: z.number().int().positive().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'لا توجد بيانات للتعديل' });

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;