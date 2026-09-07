import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from './jwt.js';

describe('jwt (توقيع وتحقق)', () => {
  const sub = '1';

  it('access token: sub/role/ver تُحمل سليمة ولا تحمل phone أو بيانات حساسة', () => {
    const t = signAccessToken({ sub, role: 'ADMIN', type: 'access', ver: 7 });
    const p = verifyAccessToken(t);
    expect(p.sub).toBe(sub);
    expect(p.role).toBe('ADMIN');
    expect(p.ver).toBe(7);
    expect(p.type).toBe('access');

    // حماية: بيانات المستخدم الحساسة لا تدخل أبدًا في التوكن (تسريب محتمل عند انكشافه)
    const decoded = jwt.decode(t) as Record<string, unknown>;
    expect(decoded.phone).toBeUndefined();
    expect(decoded.passwordHash).toBeUndefined();
    expect(decoded.password).toBeUndefined();
    expect(Object.keys(decoded).filter((k) => !['sub', 'role', 'type', 'ver', 'iat', 'exp'].includes(k))).toHaveLength(0);
  });

  it('refresh token يحمل jti (جلسة الجهاز) ولا يحمل phone', () => {
    const t = signRefreshToken({ sub, type: 'refresh', ver: 7 }, 'session-abc');
    const p = verifyRefreshToken(t);
    expect(p.sub).toBe(sub);
    expect(p.ver).toBe(7);
    expect(p.jti).toBe('session-abc');

    const decoded = jwt.decode(t) as Record<string, unknown>;
    expect(decoded.phone).toBeUndefined();
    expect(decoded.password).toBeUndefined();
  });
});