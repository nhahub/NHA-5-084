import { z } from 'zod';
import { Role } from '../../lib/prisma.js';
import { phoneSchema } from '../../lib/phone.js';

export const listUsersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  role: z.nativeEnum(Role).optional(),
  branchId: z.coerce.number().int().positive().optional(),
});

export const updateUserSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    phone: phoneSchema.optional(),
    password: z.string().min(8).max(72).optional(),
    role: z.nativeEnum(Role).optional(),
    branchId: z.number().int().positive().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'لا توجد بيانات للتعديل' });

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type ListUsersQuery = z.infer<typeof listUsersSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;