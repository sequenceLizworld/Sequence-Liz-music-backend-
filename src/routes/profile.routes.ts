// src/routes/profile.routes.ts
import { Router } from 'express';
import { profileController } from '../controllers/profile.controller';
import { authenticate } from '../middleware/authenticate';
import { requireSuperAdmin } from '../middleware/authorize';
import type { AuthenticatedRequest } from '../types/api.types';

export function createProfileRouter(): Router {
  const router = Router();

  router.get('/me', authenticate, profileController.getMe);
  router.patch('/me', authenticate, profileController.updateMe);
  router.get('/public/:userId', profileController.getPublicById);

  // Protected Super Admin governance probe endpoint (Phase 1 RBAC enforcement)
  router.get(
    '/admin/governance-status',
    authenticate,
    requireSuperAdmin,
    (req: AuthenticatedRequest, res) => {
      res.status(200).json({
        success: true,
        data: {
          superAdminId: req.auth?.userId,
          role: req.auth?.profile.role,
          governanceActive: true,
        },
      });
    }
  );

  return router;
}
