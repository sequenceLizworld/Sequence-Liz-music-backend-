import type { NextFunction, Request, Response } from 'express';
import { profileService, type ProfileService } from '../services/profile.service';
import type { AuthenticatedRequest } from '../types/api.types';
import { AppError } from '../utils/appError';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class ProfileController {
  constructor(private readonly service: ProfileService = profileService) {}

  getMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw AppError.unauthorized();
      }

      const data = await this.service.getMyProfile(req.auth.userId, req.auth.accessToken);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };

  updateMe = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.auth) {
        throw AppError.unauthorized();
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawBodyKeys = [
        ...Object.keys(body),
        ...(typeof body.artistProfile === 'object' && body.artistProfile !== null
          ? Object.keys(body.artistProfile as Record<string, unknown>)
          : []),
      ];

      const data = await this.service.updateMyProfile(req.auth.profile, req.auth.accessToken, {
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        avatarUrl:
          body.avatarUrl === null || typeof body.avatarUrl === 'string'
            ? (body.avatarUrl as string | null)
            : undefined,
        artistProfile:
          typeof body.artistProfile === 'object' && body.artistProfile !== null
            ? (body.artistProfile as {
                artistDisplayName?: string;
                accountType?: string;
                bio?: string;
                coverBannerUrl?: string | null;
                genres?: string[];
                location?: string;
                socialLinks?: Record<string, string>;
              })
            : undefined,
        rawBodyKeys,
        ipAddress: req.ip ?? null,
      });

      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };

  getPublicById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = String(req.params.userId ?? '').trim();
      if (!UUID_REGEX.test(userId)) {
        throw AppError.badRequest('User ID parameter must be a valid UUID.', 'INVALID_USER_ID');
      }

      const data = await this.service.getPublicProfile(userId);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const profileController = new ProfileController();
