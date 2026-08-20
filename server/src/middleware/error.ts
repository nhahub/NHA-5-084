import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ message: 'المسار غير موجود' });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      message: 'بيانات غير صالحة',
      errors: err.flatten().fieldErrors,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({ message: err.message, details: err.details });
    return;
  }

  if (
    err instanceof SyntaxError &&
    'body' in err &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.parse.failed'
  ) {
    res.status(400).json({ message: 'بيانات JSON غير صالحة' });
    return;
  }

  console.error('💥 Unexpected error:', err);
  res.status(500).json({ message: 'خطأ داخلي في الخادم' });
}