import type { Request, Response } from 'express';
import type { Prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import { prisma } from '../../lib/prisma.js';
import { emitToAdmins } from '../../lib/socket.js';
import { audit } from '../../lib/audit.js';
import { serializeUser } from '../auth/auth.controller.js';

export async function listUsers(req: Request, res: Response): Promise<void> {
  const { page, limit, search, role, branchId } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
    role?: string;
    branchId?: number;
  };

  const where = {
    ...(search
      ? {
          OR: [{ phone: { contains: search } }, { name: { contains: search } }],
        }
      : {}),
    ...(role ? { role: role as never } : {}),
    ...(branchId ? { branchId } : {}),
  };

  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  res.json({
    items: await Promise.all(users.map((u) => serializeUser(u))),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function getUser(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new AppError(404, 'المستخدم غير موجود');
  res.json({ user: await serializeUser(user) });
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const { phone, password, role, name, branchId, isActive } = req.body;

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'المستخدم غير موجود');

  const isSelf = id === req.user!.id;
  if (isSelf && role && role !== existing.role) {
    throw new AppError(400, 'لا يمكنك تغيير دور حسابك الحالي');
  }
  if (isSelf && isActive === false) {
    throw new AppError(400, 'لا يمكنك تعطيل حسابك الحالي');
  }

  if (phone && phone !== existing.phone) {
    const taken = await prisma.user.findUnique({ where: { phone } });
    if (taken) throw new AppError(409, 'رقم الهاتف مسجل بالفعل');
  }

  if (branchId) {
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new AppError(400, 'الفرع المختار غير موجود');
  }

  // منع تعطيل آخر مدير نشط في النظام
  if (isActive === false && existing.role === 'ADMIN') {
    const activeAdmins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
    if (existing.isActive && activeAdmins <= 1) {
      throw new AppError(400, 'لا يمكن تعطيل آخر مدير نشط');
    }
  }

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(role !== undefined ? { role } : {}),
      ...(branchId !== undefined ? { branchId } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(password !== undefined ? { passwordHash: await hashPassword(password) } : {}),
      // إبطال الجلسات الحالية: تغيير الدور/التعطيل/كلمة المرور يلغي التوكنات الصادرة سابقًا
      ...(role !== undefined || isActive !== undefined || password !== undefined
        ? { tokenVersion: { increment: 1 } }
        : {}),
    },
  });

  emitToAdmins('user:updated', await serializeUser(user));

  const changed: Record<string, unknown> = {};
  for (const k of ['name', 'phone', 'role', 'branchId', 'isActive'] as const) {
    if (req.body[k] !== undefined) changed[k] = req.body[k];
  }
  if (password !== undefined) changed.password = true;

  await audit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'USER_UPDATE',
    entity: 'USER',
    entityId: id,
    detail: { changed } as Prisma.InputJsonValue,
    ip: req.ip,
  });

  res.json({ user: await serializeUser(user) });
}

export async function deleteUser(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);

  if (id === req.user!.id) throw new AppError(400, 'لا يمكن حذف حسابك الحالي');

  // الفحص والحذف داخل معاملة واحدة بقفل الصف — يمنع فقدان مبيعة تُنشأ لحظيًا
  // (INSERT على sales يشارك في قراءة قفل FK لصف user فتُؤجل حتى انتهاء المعاملة)
  const deleted = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
    const existing = await tx.user.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'المستخدم غير موجود');

    // حارس: حذف المستخدم يمسح مبيعاته نهائيًا عبر CASCADE — منعًا لفقدان التاريخ المالي
    const salesCount = await tx.sale.count({ where: { cashierId: id } });
    if (salesCount > 0) {
      throw new AppError(400, `لا يمكن حذف مستخدم لديه ${salesCount} مبيعة — عطّل الحساب بدلًا من حذفه`);
    }

    await tx.user.delete({ where: { id } });
    return existing;
  });

  emitToAdmins('user:deleted', { id });

  await audit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'USER_DELETE',
    entity: 'USER',
    entityId: id,
    detail: { name: deleted.name, phone: deleted.phone, role: deleted.role },
    ip: req.ip,
  });

  res.json({ message: 'تم حذف المستخدم' });
}