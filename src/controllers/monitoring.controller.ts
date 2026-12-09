import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { checkSupabaseConnection } from '../db/supabase';

export class MonitoringController {
  health = (_req: Request, res: Response): void => {
    res.status(200).json({
      success: true,
      data: {
        service: 'sequence-liz-music-backend',
        status: 'HEALTHY',
        phase: 'PHASE_1_FOUNDATION',
        environment: env.nodeEnv,
        timestamp: new Date().toISOString(),
      },
    });
  };

  ready = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dbStatus = await checkSupabaseConnection();
      const statusCode = dbStatus.ok ? 200 : 503;

      res.status(statusCode).json({
        success: dbStatus.ok,
        data: {
          service: 'sequence-liz-music-backend',
          ready: dbStatus.ok,
          supabase: {
            authClientReachable: dbStatus.authClientReachable,
            adminClientReachable: dbStatus.adminClientReachable,
            tablesVerified: dbStatus.tablesVerified,
          },
          timestamp: new Date().toISOString(),
        },
        ...(dbStatus.ok
          ? {}
          : {
              error: {
                code: 'DATABASE_NOT_READY',
                message: 'Supabase connection or Phase 1 schema verification failed.',
              },
            }),
      });
    } catch (err) {
      next(err);
    }
  };
}

export const monitoringController = new MonitoringController();
