import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { isAllowedOrigin } from './config/origins.js';
import routes from './routes.js';
import { errorHandler, notFound } from './middleware/error.js';

// Generic per-IP throttle over the whole API to blunt brute force / abuse.
// Login already has its own stricter limiter; socket.io handshakes bypass
// this (different path) so live updates are unaffected.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // الإنتاج 600/IP؛ التطوير أعلى بكثير لأن الاختبارات الآلية تضرب المئات خلال دقائق
  limit: env.NODE_ENV === 'production' ? 600 : 5000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'عدد كبير من المحاولات — حاول لاحقًا' },
});

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  app.use('/api', apiLimiter, routes);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}