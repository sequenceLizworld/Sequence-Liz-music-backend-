import type { NextFunction, Response } from 'express';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository';
import type { AuthenticatedRequest } from '../types/api.types';
import type { UserRole } from '../types/domain.types';
import { AppError } from '../utils/appError';

export function requireRoles(
  allowedRoles: readonly UserRole[],
  audits: AuditRepository = auditRepository
) {
  return async function authorizeRole(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.auth) {
        throw AppError.unauthorized('Authentication is required.', 'UNAUTHORIZED');
      }

      if (!allowedRoles.includes(req.auth.profile.role)) {
        await audits.record({
          actorId: req.auth.userId,
          action: 'RBAC_FORBIDDEN_ACCESS_BLOCKED',
          resourceType: 'route',
          resourceId: req.originalUrl,
          status: 'BLOCKED',
          ipAddress: req.ip ?? null,
          metadata: {
            actualRole: req.auth.profile.role,
            requiredRoles: allowedRoles,
          },
        });

        throw AppError.forbidden(
          'Your account role is not authorized to access this resource.',
          'INSUFFICIENT_ROLE_PERMISSIONS'
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireSuperAdmin = requireRoles(['SUPER_ADMIN']);
export const requireArtistOrAdmin = requireRoles(['ARTIST', 'SUPER_ADMIN']);
