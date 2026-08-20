import type { Request, Response } from 'express';
import type { User } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../lib/jwt.js';
import { prisma } from '../../lib/prisma.js';
import { emitToAdmins } from '../../lib/socket.js';

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return undefined;
}

export async function serializeUser(user: User & { branches?: { branchId: number }[] }) {
  const branches = user.branches ?? (await prisma.userBranch.findMany({ where: { userId: user.id } }));
  return {
    id: user.id,
    phone: user.phone,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    branchIds: branches.map((b) => b.branchId),
  };
}

export async function register(req: Request, res: Response): Promise<void> {
  const { phone, password, name, role, branchIds } = req.body;

  const exists = await prisma.user.findUnique({ where: { phone } });
  if (exists) throw new AppError(409, 'رقم الهاتف مسجل بالفعل');

  if (branchIds?.length) {
    const count = await prisma.branch.count({ where: { id: { in: branchIds } } });
    if (count !== branchIds.length) throw new AppError(400, 'أحد الفروع المختارة غير موجود');
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      phone,
      passwordHash,
      name,
      role,
      branches: branchIds?.length
        ? { create: branchIds.map((branchId: number) => ({ branchId })) }
        : undefined,
    },
  });

  emitToAdmins('user:created', await serializeUser(user));

  res.status(201).json({ message: 'تم إنشاء المستخدم', user: await serializeUser(user) });
}

export async function login(req: Request, res: Response): Promise<void> {
  const { phone, password } = req.body;

  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user || !user.isActive) throw new AppError(401, 'رقم الهاتف أو كلمة المرور غير صحيحة');

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) throw new AppError(401, 'رقم الهاتف أو كلمة المرور غير صحيحة');

  const accessToken = signAccessToken({
    sub: String(user.id),
    phone: user.phone,
    role: user.role,
    type: 'access',
    ver: user.tokenVersion,
  });
  const refreshToken = signRefreshToken({
    sub: String(user.id),
    type: 'refresh',
    ver: user.tokenVersion,
  });

  res.json({
    user: await serializeUser(user),
    accessToken,
    refreshToken,
  });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) throw new AppError(401, 'انتهت الجلسة');

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new AppError(401, 'انتهت الجلسة');
  }

  const user = await prisma.user.findUnique({ where: { id: Number(payload.sub) } });
  if (!user || !user.isActive || user.tokenVersion !== payload.ver) {
    throw new AppError(401, 'انتهت الجلسة');
  }

  const accessToken = signAccessToken({
    sub: String(user.id),
    phone: user.phone,
    role: user.role,
    type: 'access',
    ver: user.tokenVersion,
  });
  const refreshToken = signRefreshToken({
    sub: String(user.id),
    type: 'refresh',
    ver: user.tokenVersion,
  });

  res.json({
    user: await serializeUser(user),
    accessToken,
    refreshToken,
  });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.json({ message: 'تم تسجيل الخروج' });
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) throw new AppError(401, 'المستخدم غير موجود');
  res.json({ user: await serializeUser(user) });
}