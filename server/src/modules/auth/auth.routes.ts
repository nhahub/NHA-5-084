import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../middleware/validate.js';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { loginSchema, registerSchema } from './auth.schema.js';
import { login, logout, me, refresh, register } from './auth.controller.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'محاولات دخول كثيرة — حاول لاحقاً' },
});

// حد خاص بالتحديث: يمنع التدوير الآلي المفرط ويخفّف الحرق على المفتاح دون تقييد الـ login
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'جلسات كثيرة متزامنة — أعد تسجيل الدخول' },
});

router.post('/register', requireAuth, requireAdmin, validate(registerSchema), asyncHandler(register));
router.post('/login', loginLimiter, validate(loginSchema), asyncHandler(login));
router.post('/refresh', refreshLimiter, asyncHandler(refresh));
router.post('/logout', requireAuth, asyncHandler(logout));
router.get('/me', requireAuth, asyncHandler(me));

export default router;