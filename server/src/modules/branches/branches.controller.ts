import type { Request, Response } from 'express';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { computeAvgSilverPrice } from '../../lib/silverAvg.js';
import { emitToAdmins } from '../../lib/socket.js';

function withSilver(branchId: number) {
  return prisma.branch.findUnique({
    where: { id: branchId },
    include: { silver: true },
  });
}

function silverJson(s: {
  menGrams: { toNumber(): number };
  womenGrams: { toNumber(): number };
  kasrGrams: { toNumber(): number };
  bullionGrams: { toNumber(): number };
}) {
  const men = s.menGrams.toNumber();
  const women = s.womenGrams.toNumber();
  const kasr = s.kasrGrams.toNumber();
  const bullion = s.bullionGrams.toNumber();
  return {
    menGrams: men,
    womenGrams: women,
    kasrGrams: kasr,
    bullionGrams: bullion,
    totalGrams: Math.round((men + women + kasr + bullion) * 1000) / 1000,
  };
}

export async function listBranches(req: Request, res: Response): Promise<void> {
  const isAdmin = req.user!.role === 'ADMIN';
  const branches = isAdmin
    ? await prisma.branch.findMany({ orderBy: { id: 'asc' }, include: { silver: true } })
    : await prisma.branch.findMany({
        where: { users: { some: { userId: req.user!.id } } },
        orderBy: { id: 'asc' },
        include: { silver: true },
      });

  const items = await Promise.all(
    branches.map(async (b) => ({
      id: b.id,
      name: b.name,
      silver: b.silver ? silverJson(b.silver) : null,
      avgSilverPrice: await computeAvgSilverPrice(b.id),
    })),
  );

  res.json({ items });
}

export async function getBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const branch = await withSilver(id);
  if (!branch) throw new AppError(404, 'الفرع غير موجود');
  res.json({
    branch: {
      id: branch.id,
      name: branch.name,
      silver: branch.silver ? silverJson(branch.silver) : null,
      avgSilverPrice: await computeAvgSilverPrice(branch.id),
    },
  });
}

export async function createBranch(req: Request, res: Response): Promise<void> {
  const { name } = req.body;

  const existing = await prisma.branch.findUnique({ where: { name } });
  if (existing) throw new AppError(409, 'اسم الفرع موجود بالفعل');

  const branch = await prisma.branch.create({
    data: { name, silver: { create: {} } },
    include: { silver: true },
  });

  emitToAdmins('branch:created', {
    id: branch.id,
    name: branch.name,
    silver: branch.silver ? silverJson(branch.silver) : null,
  });

  res.status(201).json({ branch: { id: branch.id, name: branch.name } });
}

export async function updateBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const { name } = req.body;

  const existing = await prisma.branch.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'الفرع غير موجود');

  const dup = await prisma.branch.findUnique({ where: { name } });
  if (dup && dup.id !== id) throw new AppError(409, 'اسم الفرع موجود بالفعل');

  const branch = await prisma.branch.update({ where: { id }, data: { name } });
  emitToAdmins('branch:updated', { id: branch.id, name: branch.name });
  res.json({ branch: { id: branch.id, name: branch.name } });
}

export async function deleteBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const existing = await prisma.branch.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'الفرع غير موجود');

  await prisma.branch.delete({ where: { id } });
  emitToAdmins('branch:deleted', { id });
  res.json({ message: 'تم حذف الفرع' });
}