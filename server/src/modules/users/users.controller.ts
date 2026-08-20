import type { Request, Response } from 'express';
import { AppError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import { prisma } from '../../lib/prisma.js';
import { emitToAdmins } from '../../lib/socket.js';
import { serializeUser } from '../auth/auth.controller.js';

export async function listUsers(req: Request, res: Response): Promise<void> {
  const { page, limit, search, role } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
    role?: string;
  };

  const where = {
    ...(search
      ? {
          OR: [{ phone: { contains: search } }, { name: { contains: search } }],
        }
      : {}),
    ...(role ? { role: role as never } : {}),
  };

  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: { branches: true },
    }),
  ]);

  res.json({
    items: await Promise.all(users.map((u) => serializeUser(u))),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function getUser(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const user = await prisma.user.findUnique({ where: { id }, include: { branches: true } });
  if (!user) throw new AppError(404, 'المستخدم غير موجود');
  res.json({ user: await serializeUser(user) });
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const { phone, password, role, name, isActive } = req.body;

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

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(role !== undefined ? { role } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(password !== undefined ? { passwordHash: await hashPassword(password) } : {}),
    },
    include: { branches: true },
  });

  emitToAdmins('user:updated', await serializeUser(user));
  res.json({ user: await serializeUser(user) });
}

export async function deleteUser(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);

  if (id === req.user!.id) throw new AppError(400, 'لا يمكن حذف حسابك الحالي');

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'المستخدم غير موجود');

  await prisma.user.delete({ where: { id } });
  emitToAdmins('user:deleted', { id });
  res.json({ message: 'تم حذف المستخدم' });
}

export async function assignBranches(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const { branchIds } = req.body;

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new AppError(404, 'المستخدم غير موجود');

  const count = await prisma.branch.count({ where: { id: { in: branchIds } } });
  if (count !== new Set(branchIds).size) throw new AppError(400, 'أحد الفروع غير موجود');

  await prisma.$transaction([
    prisma.userBranch.deleteMany({ where: { userId: id } }),
    ...(branchIds.length
      ? [prisma.userBranch.createMany({ data: branchIds.map((branchId: number) => ({ userId: id, branchId })) })]
      : []),
  ]);

  const updated = await prisma.user.findUnique({ where: { id }, include: { branches: true } });
  emitToAdmins('user:updated', await serializeUser(updated!));
  res.json({ user: await serializeUser(updated!) });
}

export async function removeBranch(req: Request, res: Response): Promise<void> {
  const userId = Number(req.params.id);
  const branchId = Number(req.params.branchId);

  await prisma.userBranch.deleteMany({ where: { userId, branchId } });
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { branches: true } });
  if (!user) throw new AppError(404, 'المستخدم غير موجود');

  emitToAdmins('user:updated', await serializeUser(user));
  res.json({ user: await serializeUser(user) });
}