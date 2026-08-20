import { z } from 'zod';
import { Role } from '@prisma/client';
import { phoneSchema } from '../../lib/phone.js';

const phone = phoneSchema;
const password = z.string().min(8, 'كلمة المرور 8 أحرف على الأقل').max(72);

export const registerSchema = z.object({
  phone,
  password,
  name: z.string().min(2, 'الاسم مطلوب').max(100),
  role: z.nativeEnum(Role).default(Role.EMPLOYEE),
  branchIds: z.array(z.number().int().positive()).optional(),
});

export const loginSchema = z.object({
  phone,
  password,
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;