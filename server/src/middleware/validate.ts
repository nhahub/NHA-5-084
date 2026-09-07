import type { Request, Response, NextFunction } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from '../lib/errors.js';

type Source = 'body' | 'query' | 'params';

export function validate(schema: ZodTypeAny, source: Source = 'body') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const issues = result.error.issues.map(
        (i) =>
          `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`,
      );
      const message = issues.length
        ? `بيانات غير صالحة: ${[...new Set(issues)].join('، ')}`
        : 'بيانات غير صالحة';
      next(new AppError(400, message, result.error.flatten().fieldErrors));
      return;
    }
    req[source] = result.data;
    next();
  };
}