// src/routes/monitoring.routes.ts
import { Router } from 'express';
import { monitoringController } from '../controllers/monitoring.controller';

export function createMonitoringRouter(): Router {
  const router = Router();

  router.get('/health', monitoringController.health);
  router.get('/ready', monitoringController.ready);

  return router;
}
