import compression from 'compression';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { globalErrorHandler, notFoundHandler } from './middleware/errorHandler';
import { globalApiLimiter } from './middleware/rateLimiter';
import { requestLogger } from './middleware/requestLogger';
import { createApiRouter } from './routes';
import { AppError } from './utils/appError';

export function createApp(): Express {
  const app = express();
  const allowedOrigins = env.corsOrigins.map((o) => o.replace(/\/+$/, ''));

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const cleanOrigin = origin.replace(/\/+$/, '');
        if (allowedOrigins.includes(cleanOrigin)) {
          callback(null, true);
          return;
        }
        callback(
          AppError.forbidden(`Origin "${origin}" is not allowed by CORS policy.`, 'CORS_FORBIDDEN')
        );
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(compression());
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(requestLogger);
  app.use(globalApiLimiter);

  app.use(env.apiPrefix, createApiRouter());

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}
