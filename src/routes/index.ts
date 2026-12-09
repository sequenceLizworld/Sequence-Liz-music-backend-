// src/routes/index.ts
import { Router } from 'express';
import { createAuthRouter } from './auth.routes';
import { createMonitoringRouter } from './monitoring.routes';
import { createProfileRouter } from './profile.routes';

export function createApiRouter(): Router {
  const router = Router();

  router.use('/monitoring', createMonitoringRouter());
  router.use('/auth', createAuthRouter());
  router.use('/profile', createProfileRouter());

  return router;
}
