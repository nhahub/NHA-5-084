import type { Request, Response } from 'express';
import type { Category, SystemType } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getIo } from '../../lib/socket.js';

type CategoryWithType = Category & { type: SystemType | null };

export function serializeCategory(c: CategoryWithType) {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    categoryType: c.categoryType,
    soldByWeight: c.soldByWeight,
    isActive: c.isActive,
    typeId: c.typeId,
    type: c.type ? { id: c.type.id, name: c.type.name, slug: c.type.slug } : null,
  };
}

export function slugify(s: string): string {
  return s.trim().replace(/\s+/g, '-').toLowerCase();
}

export async function listTypes(_req: Request, res: Response): Promise<void> {
  const types = await prisma.systemType.findMany({
    orderBy: { id: 'asc' },
    include: {
      categories: { where: { isActive: true, categoryType: { not: 'BULLION' } }, orderBy: { id: 'asc' }, include: { type: true } },
    },
  });
  res.json({
    items: types.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      categories: t.categories.map(serializeCategory),
    })),
  });
}

export async function listCategories(_req: Request, res: Response): Promise<void> {
  const categories = await prisma.category.findMany({
    where: { isActive: true, categoryType: { not: 'BULLION' } },
    orderBy: [{ categoryType: 'asc' }, { id: 'asc' }],
    include: { type: true },
  });
  res.json({ items: categories.map(serializeCategory) });
}

export async function createCategory(req: Request, res: Response): Promise<void> {
  const { name, categoryType, typeId, soldByWeight } = req.body;
  const slug = slugify(name);

  if (categoryType === 'ITEM') {
    const type = await prisma.systemType.findUnique({ where: { id: typeId } });
    if (!type) throw new AppError(400, 'نوع الفئة غير موجود');
    const dup = await prisma.category.findFirst({
      where: { typeId, slug, categoryType: 'ITEM' },
    });
    if (dup) throw new AppError(409, 'يوجد صنف بنفس الاسم في هذه الفئة');
  } else {
    const dup = await prisma.category.findFirst({
      where: { slug, categoryType: 'WORKSHOP' },
    });
    if (dup) throw new AppError(409, 'يوجد عمل ورشة بنفس الاسم');
  }

  const category = await prisma.category.create({
    data: {
      name,
      slug,
      categoryType,
      typeId: categoryType === 'ITEM' ? typeId : null,
      soldByWeight: soldByWeight ?? true,
    },
    include: { type: true },
  });

  getIo().emit('catalog:updated', {});
  res.status(201).json({ category: serializeCategory(category) });
}

// تعديل اسم صنف/عمل ورشة (الاسم + slug) مع منع تكرار الاسم داخل نفس الفئة
export async function updateCategory(req: Request, res: Response): Promise<void> {
  const categoryId = Number(req.params.categoryId);
  const { name } = req.body as { name: string };
  const slug = slugify(name);

  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) throw new AppError(404, 'الصنف غير موجود');

  if (category.categoryType === 'ITEM') {
    const dup = await prisma.category.findFirst({
      where: { typeId: category.typeId, slug, categoryType: 'ITEM', id: { not: categoryId } },
    });
    if (dup) throw new AppError(409, 'يوجد صنف بنفس الاسم في هذه الفئة');
  } else {
    const dup = await prisma.category.findFirst({
      where: { slug, categoryType: 'WORKSHOP', id: { not: categoryId } },
    });
    if (dup) throw new AppError(409, 'يوجد عمل ورشة بنفس الاسم');
  }

  const updated = await prisma.category.update({
    where: { id: categoryId },
    data: { name, slug },
    include: { type: true },
  });

  getIo().emit('catalog:updated', {});
  res.json({ category: serializeCategory(updated) });
}

// حذف صنف/عمل ورشة — تعطيل ناعم (isActive=false) حتى تبقى المبيعات القديمة سليمة
export async function deleteCategory(req: Request, res: Response): Promise<void> {
  const categoryId = Number(req.params.categoryId);

  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) throw new AppError(404, 'الصنف غير موجود');
  if (!category.isActive) throw new AppError(400, 'الصنف محذوف بالفعل');

  await prisma.category.update({
    where: { id: categoryId },
    data: { isActive: false },
  });

  getIo().emit('catalog:updated', {});
  res.json({ ok: true });
}