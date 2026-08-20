import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch } from '../../lib/socket.js';
import { toSilverJson } from '../silver/silver.controller.js';
import {
  ensureBullionCategory,
  refineBullion,
  roundWeight,
  syncBullionGrams,
  toBullionJson,
} from '../../lib/bullion.js';
import type { AddBullionsInput, TransferBullionsInput } from './bullion.schema.js';

async function listBullionsFor(branchId: number) {
  const rows = await prisma.branchBullion.findMany({
    where: { branchId },
    orderBy: [{ manufacturer: 'asc' }, { weightPerBullion: 'asc' }],
  });
  const items = rows.map(toBullionJson);
  return {
    items,
    totalWeight: roundWeight(items.reduce((a, r) => a + r.totalWeight, 0)),
    totalRefined: roundWeight(items.reduce((a, r) => a + r.refinedGrams, 0)),
  };
}

export async function listBullions(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const bullionCategory = await ensureBullionCategory();
  const data = await listBullionsFor(branchId);
  res.json({ ...data, bullionCategoryId: bullionCategory.id });
}

export async function addBullions(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { items } = req.body as AddBullionsInput;

  await ensureBullionCategory();

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  await prisma.$transaction(async (tx) => {
    for (const it of items) {
      const weight = roundWeight(it.weightPerBullion);
      const existing = await tx.branchBullion.findFirst({
        where: { branchId, manufacturer: it.manufacturer, weightPerBullion: weight },
      });
      if (existing) {
        // atomic count increment — no lost updates on concurrent adds
        await tx.branchBullion.update({
          where: { id: existing.id },
          data: { count: { increment: it.count } },
        });
        const row = await tx.branchBullion.findUnique({ where: { id: existing.id } });
        if (row) {
          await tx.branchBullion.update({
            where: { id: row.id },
            data: { refinedGrams: new Prisma.Decimal(refineBullion(row.count * weight)) },
          });
        }
      } else {
        await tx.branchBullion.create({
          data: {
            branchId,
            manufacturer: it.manufacturer,
            weightPerBullion: new Prisma.Decimal(weight),
            count: it.count,
            refinedGrams: new Prisma.Decimal(refineBullion(it.count * weight)),
          },
        });
      }
      await tx.silverLog.create({
        data: {
          branchId,
          type: 'BULLION',
          deltaGrams: new Prisma.Decimal(refineBullion(it.count * weight)),
          reason: 'BULLION_ADD',
          note: `إضافة ${it.count} سبيكة من ${it.manufacturer} (${weight} جم)`,
          userId: req.user!.id,
        },
      });
    }
    await syncBullionGrams(tx, branchId, req.user!.id);
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) {
    emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(newSilver) });
    emitToBranch(branchId, 'bullion:updated', { branchId });
  }

  res.status(201).json({
    ...(await listBullionsFor(branchId)),
    silver: newSilver ? toSilverJson(newSilver) : null,
  });
}

export async function transferBullions(req: Request, res: Response): Promise<void> {
  const fromBranchId = Number(req.params.id);
  const { toBranchId, items } = req.body as TransferBullionsInput;

  if (fromBranchId === toBranchId) throw new AppError(400, 'اختر فرعاً آخر للتحويل');

  const [fromBranch, toBranch] = await Promise.all([
    prisma.branch.findUnique({ where: { id: fromBranchId }, include: { silver: true } }),
    prisma.branch.findUnique({ where: { id: toBranchId }, include: { silver: true } }),
  ]);
  if (!fromBranch) throw new AppError(404, 'فرع التحويل غير موجود');
  if (!toBranch) throw new AppError(404, 'الفرع الوجهة غير موجود');

  await prisma.$transaction(async (tx) => {
    for (const it of items) {
      const weight = roundWeight(it.weightPerBullion);
      const existing = await tx.branchBullion.findFirst({
        where: { branchId: fromBranchId, manufacturer: it.manufacturer, weightPerBullion: weight },
      });
      if (!existing) {
        throw new AppError(
          400,
          `العدد غير كافٍ من سبائك ${it.manufacturer} (${weight} جم) — المتوفر 0`,
        );
      }
      // guarded atomic decrement — the WHERE clause enforces the count
      // invariant so concurrent transfers cannot double-sell bullions
      const guarded = await tx.branchBullion.updateMany({
        where: { id: existing.id, count: { gte: it.count } },
        data: { count: { decrement: it.count } },
      });
      if (guarded.count !== 1) {
        throw new AppError(
          400,
          `العدد غير كافٍ من سبائك ${it.manufacturer} (${weight} جم) — المتوفر ${existing.count}`,
        );
      }
      const fromRow = await tx.branchBullion.findUnique({ where: { id: existing.id } });
      if (!fromRow) throw new AppError(400, 'خطأ في مخزون السبائك');
      if (fromRow.count === 0) {
        await tx.branchBullion.delete({ where: { id: fromRow.id } });
      } else {
        await tx.branchBullion.update({
          where: { id: fromRow.id },
          data: { refinedGrams: new Prisma.Decimal(refineBullion(fromRow.count * weight)) },
        });
      }

      const target = await tx.branchBullion.findFirst({
        where: { branchId: toBranchId, manufacturer: it.manufacturer, weightPerBullion: weight },
      });
      if (target) {
        await tx.branchBullion.update({
          where: { id: target.id },
          data: { count: { increment: it.count } },
        });
        const tRow = await tx.branchBullion.findUnique({ where: { id: target.id } });
        if (tRow) {
          await tx.branchBullion.update({
            where: { id: tRow.id },
            data: { refinedGrams: new Prisma.Decimal(refineBullion(tRow.count * weight)) },
          });
        }
      } else {
        await tx.branchBullion.create({
          data: {
            branchId: toBranchId,
            manufacturer: it.manufacturer,
            weightPerBullion: new Prisma.Decimal(weight),
            count: it.count,
            refinedGrams: new Prisma.Decimal(refineBullion(it.count * weight)),
          },
        });
      }

      await tx.silverLog.create({
        data: {
          branchId: fromBranchId,
          type: 'BULLION',
          deltaGrams: new Prisma.Decimal(-refineBullion(it.count * weight)),
          reason: 'BULLION_TRANSFER_OUT',
          note: `تحويل ${it.count} سبيكة من ${it.manufacturer} (${weight} جم) إلى: ${toBranch.name}`,
          userId: req.user!.id,
        },
      });
      await tx.silverLog.create({
        data: {
          branchId: toBranchId,
          type: 'BULLION',
          deltaGrams: new Prisma.Decimal(refineBullion(it.count * weight)),
          reason: 'BULLION_TRANSFER_IN',
          note: `تحويل من: ${fromBranch.name}`,
          userId: req.user!.id,
        },
      });
    }
    await syncBullionGrams(tx, fromBranchId, req.user!.id);
    await syncBullionGrams(tx, toBranchId, req.user!.id);
  });

  const [newFrom, newTo] = await Promise.all([
    prisma.branchSilver.findUnique({ where: { branchId: fromBranchId } }),
    prisma.branchSilver.findUnique({ where: { branchId: toBranchId } }),
  ]);
  for (const b of [fromBranchId, toBranchId]) {
    emitToBranch(b, 'bullion:updated', { branchId: b });
  }
  if (newFrom) emitToBranch(fromBranchId, 'silver:updated', { silver: toSilverJson(newFrom) });
  if (newTo) emitToBranch(toBranchId, 'silver:updated', { silver: toSilverJson(newTo) });

  res.json({
    from: newFrom ? toSilverJson(newFrom) : null,
    to: newTo ? toSilverJson(newTo) : null,
    ...(await listBullionsFor(fromBranchId)),
  });
}