import type { NextFunction, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseAuth } from '../db/supabase';
import { profileRepository, type ProfileRepository } from '../repositories/profile.repository';
import type { AuthenticatedRequest } from '../types/api.types';
import { toAuthenticatedUserDTO } from '../types/domain.types';
import { AppError } from '../utils/appError';

function extractBearerToken(authHeader: string | undefined): string {
  if (!authHeader) {
    throw AppError.unauthorized('Missing Authorization header.', 'MISSING_AUTH_HEADER');
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
    throw AppError.unauthorized(
      'Authorization header must follow "Bearer <token>" format.',
      'INVALID_AUTH_HEADER'
    );
  }

  return parts[1];
}

export function createAuthenticateMiddleware(
  authClient: SupabaseClient = supabaseAuth,
  profiles: ProfileRepository = profileRepository
) {
  return async function authenticate(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const accessToken = extractBearerToken(req.headers.authorization);

      // Verify JWT directly against Supabase Auth server (never trust decoded unverified payloads)
      const { data, error } = await authClient.auth.getUser(accessToken);

      if (error || !data.user) {
        throw AppError.unauthorized(
          'Invalid or expired authentication token.',
          'INVALID_OR_EXPIRED_TOKEN'
        );
      }

      const profile = await profiles.findUserProfileByIdAdmin(data.user.id);
      if (!profile) {
        throw AppError.unauthorized(
          'Authenticated user does not have a provisioned platform profile.',
          'PROFILE_NOT_PROVISIONED'
        );
      }

      if (profile.is_suspended) {
        throw AppError.forbidden(
          'This account has been suspended by platform governance.',
          'ACCOUNT_SUSPENDED'
        );
      }

      req.auth = {
        userId: profile.id,
        email: profile.email,
        accessToken,
        profile,
        userDto: toAuthenticatedUserDTO(profile),
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const authenticate = createAuthenticateMiddleware();
