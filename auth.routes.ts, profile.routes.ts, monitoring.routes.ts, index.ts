// src/routes/auth.routes.ts
import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/authenticate';
import { authMutationLimiter, superAdminClaimLimiter } from '../middleware/rateLimiter';

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/bootstrap-status', authController.bootstrapStatus);

  // Unified + role-specific registration endpoints (matches RegisterPage.tsx)
  router.post('/register', authMutationLimiter, authController.registerUnified);
  router.post('/register/listener', authMutationLimiter, authController.registerListener);
  router.post('/register/artist', authMutationLimiter, authController.registerArtist);

  // Session & token-backed auth endpoints
  router.post('/login', authMutationLimiter, authController.login);
  router.post('/logout', authenticate, authController.logout);
  router.get('/me', authenticate, authController.me);

  // One-time authenticated & password-verified Super Admin ownership claim
  router.post(
    '/claim-super-admin',
    superAdminClaimLimiter,
    authenticate,
    authController.claimSuperAdmin
  );

  return router;
}
