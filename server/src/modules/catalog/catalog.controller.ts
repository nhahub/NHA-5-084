import type { Request, Response } from 'express';
import type { Category, ItemType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getIo } from '../../lib/socket.js';

function serializeCategory(c: Category & { type: ItemType }) {
  return {
    id: c.id,
    name: c.name,
    slug: `${c.type.slug}-${c.id}`,
    categoryType: c.type.slug === 'workshop' ? 'WORKSHOP' : 'ITEM',
    soldByWeight: c.soldByWeight,
    typeId: c.typeId,
    type: { id: c.type.id, name: c.type.name, slug: c.type.slug },
    typeName: c.type.name,
    typeSlug: c.type.slug,
  };
}

export async function listItemTypes(_req: Request, res: Response): Promise<void> {
  const types = await prisma.itemType.findMany({
    orderBy: { id: 'asc' },
    include: { categories: { orderBy: { name: 'asc' } } },
  });
  res.json({
    items: types.map((type) => ({
      ...type,
      categories: type.categories.map((category) => serializeCategory({ ...category, type })),
    })),
  });
}

export async function listCategories(_req: Request, res: Response): Promise<void> {
  const categories = await prisma.category.findMany({
    orderBy: [{ typeId: 'asc' }, { name: 'asc' }],
    include: { type: true },
  });

  // group by type for the frontend
  const grouped = new Map<number, { typeId: number; typeName: string; typeSlug: string; categories: ReturnType<typeof serializeCategory>[] }>();
  for (const c of categories) {
    const key = c.typeId;
    if (!grouped.has(key)) {
      grouped.set(key, { typeId: c.type.id, typeName: c.type.name, typeSlug: c.type.slug, categories: [] });
    }
    grouped.get(key)!.categories.push(serializeCategory(c));
  }

  const flat = categories.map(serializeCategory);
  res.json({
    items: flat,
    flat: categories.map(serializeCategory),
    grouped: [...grouped.values()],
  });
}

export async function createCategory(req: Request, res: Response): Promise<void> {
  const { name, typeId, soldByWeight } = req.body as { name: string; typeId: number; soldByWeight: boolean };

  const type = await prisma.itemType.findUnique({ where: { id: typeId } });
  if (!type) throw new AppError(404, 'النوع غير موجود');

  const dup = await prisma.category.findFirst({ where: { typeId, name: name.trim() } });
  if (dup) throw new AppError(409, 'يوجد صنف بنفس الاسم في هذا النوع');

  const category = await prisma.category.create({
    data: { name: name.trim(), typeId, soldByWeight },
    include: { type: true },
  });

  getIo().emit('catalog:updated', {});
  res.status(201).json({ category: serializeCategory(category) });
}

export async function updateCategory(req: Request, res: Response): Promise<void> {
  const categoryId = Number(req.params.categoryId);
  const { name, soldByWeight } = req.body as { name?: string; soldByWeight?: boolean };

  const category = await prisma.category.findUnique({ where: { id: categoryId }, include: { type: true } });
  if (!category) throw new AppError(404, 'الصنف غير موجود');

  if (name !== undefined && name.trim() !== category.name) {
    const dup = await prisma.category.findFirst({
      where: { typeId: category.typeId, name: name.trim(), id: { not: categoryId } },
    });
    if (dup) throw new AppError(409, 'يوجد صنف بنفس الاسم في هذا النوع');
  }

  const updated = await prisma.category.update({
    where: { id: categoryId },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(soldByWeight !== undefined ? { soldByWeight } : {}),
    },
    include: { type: true },
  });

  getIo().emit('catalog:updated', {});
  res.json({ category: serializeCategory(updated) });
}

export async function deleteCategory(req: Request, res: Response): Promise<void> {
  const categoryId = Number(req.params.categoryId);

  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) throw new AppError(404, 'الصنف غير موجود');

  await prisma.category.delete({ where: { id: categoryId } });

  getIo().emit('catalog:updated', {});
  res.json({ message: 'تم حذف الصنف' });
}

// ── إدارة الأنواع (أدمن فقط) ──

export async function createItemType(req: Request, res: Response): Promise<void> {
  const { name, slug } = req.body as { name: string; slug: string };

  const dup = await prisma.itemType.findFirst({ where: { OR: [{ name }, { slug }] } });
  if (dup) throw new AppError(409, 'يوجد نوع بنفس الاسم أو الرمز');

  const itemType = await prisma.itemType.create({ data: { name: name.trim(), slug: slug.trim() } });

  getIo().emit('catalog:updated', {});
  res.status(201).json({ itemType });
}

export async function deleteItemType(req: Request, res: Response): Promise<void> {
  const typeId = Number(req.params.typeId);
  const catCount = await prisma.category.count({ where: { typeId } });
  if (catCount > 0) throw new AppError(400, `لا يمكن حذف النوع لاحتوائه على ${catCount} صنف`);

  await prisma.itemType.delete({ where: { id: typeId } });
  getIo().emit('catalog:updated', {});
  res.json({ message: 'تم حذف النوع' });
}

export async function createBullionType(req: Request, res: Response): Promise<void> {
  const { name } = req.body as { name: string };

  const dup = await prisma.bullionType.findFirst({ where: { name: name.trim() } });
  if (dup) throw new AppError(409, 'يوجد نوع سبائك بنفس الاسم');

  const bullionType = await prisma.bullionType.create({
    data: { name: name.trim() },
  });

  getIo().emit('catalog:updated', {});
  res.status(201).json({ bullionType: { id: bullionType.id, name: bullionType.name } });
}

export async function listBullionTypes(_req: Request, res: Response): Promise<void> {
  const types = await prisma.bullionType.findMany({ orderBy: { id: 'asc' } });
  res.json({ items: types });
}

export async function updateBullionType(req: Request, res: Response): Promise<void> {
  const bullionTypeId = Number(req.params.bullionTypeId);
  const { name } = req.body as { name: string };

  const exists = await prisma.bullionType.findUnique({ where: { id: bullionTypeId } });
  if (!exists) throw new AppError(404, 'نوع السبائك غير موجود');

  const dup = await prisma.bullionType.findFirst({ where: { name: name.trim() } });
  if (dup) throw new AppError(409, 'يوجد نوع سبائك بنفس الاسم');

  const bullionType = await prisma.bullionType.update({
    where: { id: bullionTypeId },
    data: { name: name.trim() },
  });

  getIo().emit('catalog:updated', {});
  res.json({ bullionType: { id: bullionType.id, name: bullionType.name } });
}

export async function deleteBullionType(req: Request, res: Response): Promise<void> {
  const bullionTypeId = Number(req.params.bullionTypeId);
  const type = await prisma.bullionType.findUnique({ where: { id: bullionTypeId } });
  if (!type) throw new AppError(404, 'نوع السبائك غير موجود');

  const branchCount = await prisma.branchBullion.count({ where: { bullionTypeId } });
  if (branchCount > 0) throw new AppError(400, `لا يمكن حذف النوع لاحتوائه على ${branchCount} سجل سبائك في الفروع`);

  await prisma.bullionType.delete({ where: { id: bullionTypeId } });
  getIo().emit('catalog:updated', {});
  res.json({ message: 'تم حذف نوع السبائك' });
}