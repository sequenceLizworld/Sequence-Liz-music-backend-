import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import type { AuthenticatedRequest } from '../types/api.types';
import { AppError } from '../utils/appError';
import { logger } from '../utils/logger';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(
    AppError.notFound(
      `Route ${req.method} ${req.originalUrl} does not exist.`,
      'ROUTE_NOT_FOUND'
    )
  );
}

export function globalErrorHandler(
  err: unknown,
  req: AuthenticatedRequest,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON_PAYLOAD',
        message: 'Malformed JSON request body.',
      },
    });
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error('Operational server error', {
        requestId: req.requestId,
        code: err.code,
        message: err.message,
        path: req.originalUrl,
      });
    }

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details && err.details.length > 0 ? { details: err.details } : {}),
      },
    });
    return;
  }

  const unexpectedMessage = err instanceof Error ? err.message : 'Unknown error';
  logger.error('Unhandled server exception', {
    requestId: req.requestId,
    path: req.originalUrl,
    reason: unexpectedMessage,
  });

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message:
        env.nodeEnv === 'production'
          ? 'An unexpected error occurred.'
          : unexpectedMessage,
    },
  });
      }
