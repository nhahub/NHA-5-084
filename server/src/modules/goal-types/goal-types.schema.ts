import { z } from 'zod';

export const createGoalTypeSchema = z.object({
  name: z.string().trim().min(2, 'اسم صنف الهدف مطلوب (حرفان على الأقل)').max(50),
});

export const updateGoalTypeSchema = z.object({
  name: z.string().trim().min(2, 'اسم صنف الهدف مطلوب (حرفان على الأقل)').max(50),
});

export const paramGoalTypeSchema = z.object({
  goalTypeId: z.coerce.number().int().positive(),
});