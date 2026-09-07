import type { NextFunction, Request, Response } from 'express';
import type { Role } from '../lib/prisma.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { extractBearerToken } from '../modules/auth/auth.controller.js';

export interface AuthUser {
  id: number;
  name: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) throw new AppError(401, 'التسجيل مطلوب');

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      // JsonWebTokenError/TokenExpiredError/NotBeforeError → جلسة منتهية أو توكن مشوّه، وليس خطأ خادم
      throw new AppError(401, 'انتهت الجلسة أو التوكن غير صالح');
    }

    const user = await prisma.user.findUnique({ where: { id: Number(payload.sub) } });
    if (!user) throw new AppError(401, 'المستخدم غير موجود');
    if (payload.ver !== user.tokenVersion) throw new AppError(401, 'انتهت الجلسة — سجّل الدخول من جديد');
    if (user.isActive === false) throw new AppError(403, 'هذا الحساب محظور');

    req.user = { id: user.id, name: user.name, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'ADMIN') {
    next(new AppError(403, 'غير مصرح — هذه العملية للأدمن فقط'));
    return;
  }
  next();
}

export async function canAccessBranch(userId: number, branchId: number): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, branchId: true } });
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  // Check if user's branch matches
  return user.branchId === branchId;
}

export function requireBranchAccess(param = 'id') {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const branchId = Number(req.params[param]);
      if (!Number.isInteger(branchId) || branchId <= 0) {
        throw new AppError(400, 'معرف الفرع غير صالح');
      }
      if (!req.user) throw new AppError(401, 'التسجيل مطلوب');
      const allowed = await canAccessBranch(req.user.id, branchId);
      if (!allowed) throw new AppError(403, 'لا تملك صلاحية الوصول لهذا الفرع');
      next();
    } catch (err) {
      next(err);
    }
  };
}