import type { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

// تحييف السبائك: الوزن بعد التحييف = (الوزن الخام ÷ 925) × 999
export const BULLION_CARAT = 999;
export const BULLION_REFINE_FACTOR = 999 / 925;

export function refineBullion(rawGrams: number): number {
  return Math.round(rawGrams * BULLION_REFINE_FACTOR * 1000) / 1000;
}

export function roundWeight(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export async function getBullionCategory() {
  return prisma.category.findFirst({
    where: { slug: 'bullion', categoryType: 'BULLION' },
  });
}

// فئة نظامية واحدة للسبائك تُستخدم كمرجع في عناصر البيع (categoryId)
export async function ensureBullionCategory() {
  const existing = await getBullionCategory();
  if (existing) return existing;
  return prisma.category.create({
    data: {
      name: 'سبيكة',
      slug: 'bullion',
      categoryType: 'BULLION',
      soldByWeight: true,
    },
  });
}

export function toBullionJson(b: {
  id: number;
  manufacturer: string;
  weightPerBullion: { toNumber(): number };
  count: number;
  refinedGrams: { toNumber(): number };
}) {
  const weight = b.weightPerBullion.toNumber();
  return {
    id: b.id,
    manufacturer: b.manufacturer,
    weightPerBullion: weight,
    count: b.count,
    totalWeight: roundWeight(b.count * weight),
    refinedGrams: b.refinedGrams.toNumber(),
  };
}

// إعادة حساب رصيد السبائك المحيّف بالفرع = مجموع refinedGrams لكل الصفوف
// حتى يظل BranchSilver.bullionGrams مطابقاً دائماً لمخزون السبائك التفصيلي.
export async function syncBullionGrams(
  tx: Prisma.TransactionClient,
  branchId: number,
  updatedBy: number,
): Promise<number> {
  const rows = await tx.branchBullion.findMany({ where: { branchId } });
  const sum = roundWeight(rows.reduce((a, r) => a + r.refinedGrams.toNumber(), 0));
  await tx.branchSilver.upsert({
    where: { branchId },
    create: { branchId, bullionGrams: sum, updatedBy },
    update: { bullionGrams: sum, updatedBy },
  });
  return sum;
}