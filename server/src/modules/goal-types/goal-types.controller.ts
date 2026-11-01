import type { Request, Response } from 'express';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getIo } from '../../lib/socket.js';

function serializeType(t: any) {
  return { id: t.id, name: t.name, createdAt: t.createdAt };
}

// ─────────────────────────── القائمة (أي مستخدم) ───────────────────────────

export async function listGoalTypes(_req: Request, res: Response): Promise<void> {
  const types = await prisma.goalType.findMany({ orderBy: { id: 'asc' } });
  res.json({ items: types.map(serializeType) });
}

function emit(type: 'created' | 'updated' | 'deleted', payload: object): void {
  getIo().emit(`goal-type:${type}`, payload);
}

// ─────────────────────────── إنشاء صنف هدف (أدمن) ───────────────────────────

export async function createGoalType(req: Request, res: Response): Promise<void> {
  const name = String(req.body.name ?? '').trim();

  const dup = await prisma.goalType.findFirst({ where: { name } });
  if (dup) throw new AppError(409, 'يوجد صنف هدف بنفس الاسم');

  const goalType = await prisma.goalType.create({ data: { name } });

  emit('created', { goalType: serializeType(goalType) });
  res.status(201).json({ goalType: serializeType(goalType) });
}

// ─────────────────────────── تعديل صنف هدف (أدمن) ───────────────────────────

export async function updateGoalType(req: Request, res: Response): Promise<void> {
  const goalTypeId = Number(req.params.goalTypeId);
  const name = String(req.body.name ?? '').trim();

  const existing = await prisma.goalType.findUnique({ where: { id: goalTypeId } });
  if (!existing) throw new AppError(404, 'صنف الهدف غير موجود');

  const dup = await prisma.goalType.findFirst({ where: { name, id: { not: goalTypeId } } });
  if (dup) throw new AppError(409, 'يوجد صنف هدف بنفس الاسم');

  const goalType = await prisma.goalType.update({ where: { id: goalTypeId }, data: { name } });

  emit('updated', { goalType: serializeType(goalType) });
  res.json({ goalType: serializeType(goalType) });
}

// ─────────────────────────── حذف صنف هدف (أدمن) ───────────────────────────
// الحذف فوري وغير مُدمِّر للمعنى: الأهداف المرتبطة بها تفضُل باسمها المحفوظ
// (branch_goals.name نسخة مستقلة) ويُفصل رابط goal_type_id فقط.

export async function deleteGoalType(req: Request, res: Response): Promise<void> {
  const goalTypeId = Number(req.params.goalTypeId);

  const existing = await prisma.goalType.findUnique({ where: { id: goalTypeId } });
  if (!existing) throw new AppError(404, 'صنف الهدف غير موجود');

  await prisma.$transaction(async (tx: any) => {
    await tx.goal.updateMany({ where: { goalTypeId }, data: { goalTypeId: null } });
    await tx.goalType.delete({ where: { id: goalTypeId } });
  });

  emit('deleted', { id: goalTypeId });
  res.json({ message: 'تم حذف صنف الهدف — وتبقى الأهداف القديمة محفوظة باسمها' });
}