import type { Request, Response } from 'express';
import type { User } from '../../lib/prisma.js';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../lib/jwt.js';
import { prisma } from '../../lib/prisma.js';
import { emitToAdmins } from '../../lib/socket.js';
import { audit } from '../../lib/audit.js';
import { env } from '../../config/env.js';

// ذرة bcrypt لسلسلة عشوائية لمرة واحدة — تُستخدم لمقارنة وهمية عند غياب المستخدم
// (مكافحة هجمات التوقيت: زمن استجابة موحّد فلا يُستنتج وجود الحساب من التأخير)
const DUMMY_HASH = await hashPassword('dummy-timing-guard-' + Math.random());

function refreshExpiryMs(): number {
  const raw = env.JWT_REFRESH_EXPIRES;
  const m = /^(\d+)([smhd])$/.exec(raw);
  if (!m) return 30 * 24 * 60 * 60 * 1000;
  const n = Number(m[1]);
  const unit = m[2] === 's' ? 1000 : m[2] === 'm' ? 60_000 : m[2] === 'h' ? 3_600_000 : 86_400_000;
  return n * unit;
}

async function createSession(userId: number): Promise<string> {
  const jti = randomUUID();
  await prisma.session.create({
    data: { id: jti, userId, expiresAt: new Date(Date.now() + refreshExpiryMs()) },
  });
  return jti;
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return undefined;
}

export async function serializeUser(user: User) {
  return {
    id: user.id,
    phone: user.phone,
    name: user.name,
    role: user.role,
    branchId: user.branchId,
    branchIds: user.branchId == null ? [] : [user.branchId],
    isActive: user.isActive,
  };
}

export async function register(req: Request, res: Response): Promise<void> {
  const { phone, password, name, role, branchId } = req.body;

  const exists = await prisma.user.findUnique({ where: { phone } });
  if (exists) throw new AppError(409, 'رقم الهاتف مسجل بالفعل');

  if (branchId) {
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new AppError(400, 'الفرع المختار غير موجود');
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      phone,
      passwordHash,
      name,
      role,
      branchId,
    },
  });

  emitToAdmins('user:created', await serializeUser(user));

  await audit({
    actorId: req.user?.id ?? null,
    actorName: req.user?.name ?? null,
    action: 'USER_CREATE',
    entity: 'USER',
    entityId: user.id,
    detail: { name: user.name, role: user.role, branchId: user.branchId },
    ip: req.ip,
  });

  res.status(201).json({ message: 'تم إنشاء المستخدم', user: await serializeUser(user) });
}

export async function login(req: Request, res: Response): Promise<void> {
  const { phone, password } = req.body;

  try {
    const user = await prisma.user.findUnique({ where: { phone } });
    // مكافحة هجمات التوقيت: مقارنة bcrypt الوهمية دائمًا لتوحيد زمن الاستجابة
    // حتى عندما لا يوجد المستخدم — يمنع استنتاج وجود الحساب من فرق الزمن
    const valid = user ? await verifyPassword(password, user.passwordHash) : await verifyPassword(password, DUMMY_HASH);
    if (!user || !valid) throw new AppError(401, 'رقم الهاتف أو كلمة المرور غير صحيحة');
    if (user.isActive === false) throw new AppError(403, 'هذا الحساب محظور — تواصل مع المدير');

    const jti = await createSession(user.id);
    const accessToken = signAccessToken({
      sub: String(user.id),
      role: user.role,
      type: 'access',
      ver: user.tokenVersion,
    });
    const refreshToken = signRefreshToken(
      {
        sub: String(user.id),
        type: 'refresh',
        ver: user.tokenVersion,
      },
      jti,
    );

    await audit({
      actorId: user.id,
      actorName: user.name,
      action: 'LOGIN',
      entity: 'USER',
      entityId: user.id,
      ip: req.ip,
    });

    res.json({
      user: await serializeUser(user),
      accessToken,
      refreshToken,
    });
  } catch (err) {
    if (err instanceof AppError && (err.status === 401 || err.status === 403)) {
      await audit({
        actorId: null,
        actorName: null,
        action: 'LOGIN_FAILED',
        entity: 'USER',
        detail: { phone },
        ip: req.ip,
      });
    }
    throw err;
  }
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
  if (!user) {
    throw new AppError(401, 'انتهت الجلسة');
  }
  if (user.isActive === false) throw new AppError(403, 'هذا الحساب محظور — تواصل مع المدير');
  if (payload.ver !== user.tokenVersion) throw new AppError(401, 'انتهت الجلسة — سجّل الدخول من جديد');

  // جلسة الجهاز الحالي يجب أن تكون قائمة (logout أو انتهاء صلاحية يحذفها) — دون إبطال باقي الأجهزة
  const session = await prisma.session.findUnique({ where: { id: payload.jti } });
  if (!session || session.userId !== user.id || session.expiresAt < new Date()) {
    throw new AppError(401, 'انتهت هذه الجلسة — سجّل الدخول من جديد');
  }

  // تدوير الجلسة: إبطال التوكنة القديمة وإصدار توكنة تحديث جديدة لنفس الجهاز
  const newJti = randomUUID();
  await prisma.$transaction([
    prisma.session.delete({ where: { id: session.id } }),
    prisma.session.create({
      data: { id: newJti, userId: user.id, expiresAt: new Date(Date.now() + refreshExpiryMs()) },
    }),
  ]);

  const accessToken = signAccessToken({
    sub: String(user.id),
    role: user.role,
    type: 'access',
    ver: user.tokenVersion,
  });
  const refreshToken = signRefreshToken(
    {
      sub: String(user.id),
      type: 'refresh',
      ver: user.tokenVersion,
    },
    newJti,
  );

  res.json({
    user: await serializeUser(user),
    accessToken,
    refreshToken,
  });
}

export async function logout(req: Request, res: Response): Promise<void> {
  // حذف جلسة الجهاز الحالي فقط عبر الـ refresh token — لا يُبطل جلسات الأجهزة الأخرى
  if (req.user) {
    const refreshTokenStr = req.body?.refreshToken as string | undefined;
    if (refreshTokenStr) {
      try {
        const payload = verifyRefreshToken(refreshTokenStr);
        if (Number(payload.sub) === req.user.id) {
          await prisma.session.deleteMany({ where: { id: payload.jti, userId: req.user.id } });
        }
      } catch {
        // توكن تالف/منتهي — نحذف ما أمكن بأمان
      }
    }
    await audit({
      actorId: req.user.id,
      actorName: req.user.name,
      action: 'LOGOUT',
      entity: 'USER',
      entityId: req.user.id,
      ip: req.ip,
    });
  }
  res.json({ message: 'تم تسجيل الخروج' });
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) throw new AppError(401, 'المستخدم غير موجود');
  res.json({ user: await serializeUser(user) });
}