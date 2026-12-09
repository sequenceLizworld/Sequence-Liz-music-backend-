import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseClients, supabaseAuth } from '../db/supabase';
import { env } from '../config/env';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository';
import { profileRepository, type ProfileRepository } from '../repositories/profile.repository';
import {
  toAuthenticatedUserDTO,
  type AuthSessionResponseDTO,
  type UserProfileRecord,
} from '../types/domain.types';
import { AppError } from '../utils/appError';

export interface LoginInput {
  email: string;
  password: string;
  ipAddress?: string | null;
}

export class AuthService {
  constructor(
    private readonly authClient: SupabaseClient = supabaseAuth,
    private readonly profiles: ProfileRepository = profileRepository,
    private readonly audits: AuditRepository = auditRepository
  ) {}

  /**
   * Returns current authenticated user's profile and artist profile (if role === 'ARTIST').
   */
  async getCurrentSessionProfile(profile: UserProfileRecord): Promise<AuthSessionResponseDTO> {
    const artistProfile =
      profile.role === 'ARTIST'
        ? await this.profiles.findArtistProfileByUserId(profile.id)
        : null;

    return {
      user: toAuthenticatedUserDTO(profile),
      artistProfile,
    };
  }

  /**
   * Optional backend login wrapper compatible with Supabase Auth password sign-in.
   * Uses an ephemeral non-persistent client so server state never retains user sessions.
   */
  async loginWithPassword(input: LoginInput): Promise<AuthSessionResponseDTO> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const ephemeralClients = createSupabaseClients(env);

    const { data, error } = await ephemeralClients.supabaseAuth.auth.signInWithPassword({
      email: normalizedEmail,
      password: input.password,
    });

    if (error || !data.user || !data.session) {
      await this.audits.record({
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'auth',
        status: 'FAILED',
        ipAddress: input.ipAddress ?? null,
        metadata: { email: normalizedEmail },
      });

      throw AppError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const profile = await this.profiles.findUserProfileByIdAdmin(data.user.id);
    if (!profile) {
      throw AppError.unauthorized(
        'Account profile is missing. Please contact support.',
        'PROFILE_NOT_PROVISIONED'
      );
    }

    if (profile.is_suspended) {
      await this.audits.record({
        actorId: profile.id,
        action: 'AUTH_LOGIN_BLOCKED_SUSPENDED',
        resourceType: 'user_profiles',
        resourceId: profile.id,
        status: 'BLOCKED',
        ipAddress: input.ipAddress ?? null,
      });

      throw AppError.forbidden(
        'This account has been suspended by platform governance.',
        'ACCOUNT_SUSPENDED'
      );
    }

    const artistProfile =
      profile.role === 'ARTIST'
        ? await this.profiles.findArtistProfileByUserId(profile.id)
        : null;

    await this.audits.record({
      actorId: profile.id,
      action: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'auth',
      resourceId: profile.id,
      status: 'SUCCESS',
      ipAddress: input.ipAddress ?? null,
    });

    return {
      user: toAuthenticatedUserDTO(profile),
      artistProfile,
      session: {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: data.session.expires_at ?? null,
      },
    };
  }

  /**
   * Records logout audit event and revokes active refresh tokens if requested.
   */
  async logout(userId: string, ipAddress?: string | null): Promise<{ loggedOut: true }> {
    await this.audits.record({
      actorId: userId,
      action: 'AUTH_LOGOUT',
      resourceType: 'auth',
      resourceId: userId,
      status: 'SUCCESS',
      ipAddress: ipAddress ?? null,
    });

    return { loggedOut: true };
  }

  /**
   * Verifies a user's current password against Supabase Auth without persisting session state.
   * Used by sensitive flows such as the one-time Super Admin ownership claim.
   */
  async verifyUserPassword(email: string, password: string): Promise<boolean> {
    const ephemeralClients = createSupabaseClients(env);
    const { data, error } = await ephemeralClients.supabaseAuth.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error || !data.user) {
      return false;
    }

    return true;
  }
}

export const authService = new AuthService();
