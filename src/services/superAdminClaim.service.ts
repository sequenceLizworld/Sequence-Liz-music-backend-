import type { SupabaseClient } from '@supabase/supabase-js';
import { env, type AppEnv } from '../config/env';
import { supabaseAdmin } from '../db/supabase';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository';
import { profileRepository, type ProfileRepository } from '../repositories/profile.repository';
import { authService, type AuthService } from './auth.service';
import type { AuthenticatedUserDTO, UserProfileRecord } from '../types/domain.types';
import { toAuthenticatedUserDTO } from '../types/domain.types';
import { AppError } from '../utils/appError';
import { timingSafeSecretEqual } from '../utils/crypto';

export interface BootstrapStatusDTO {
  superAdminExists: boolean;
  claimAvailable: boolean;
}

export interface ClaimSuperAdminInput {
  authenticatedProfile: UserProfileRecord;
  password: string;
  claimSecret: string;
  ipAddress?: string | null;
}

export interface ClaimSuperAdminResultDTO {
  user: AuthenticatedUserDTO;
  claimedAt: string;
}

export class SuperAdminClaimService {
  constructor(
    private readonly adminClient: SupabaseClient = supabaseAdmin,
    private readonly profiles: ProfileRepository = profileRepository,
    private readonly audits: AuditRepository = auditRepository,
    private readonly auth: Pick<AuthService, 'verifyUserPassword'> = authService,
    private readonly config: Pick<
      AppEnv,
      'superAdminClaimSecret' | 'isSuperAdminClaimEnabled'
    > = env
  ) {}

  /**
   * Public bootstrap status endpoint.
   * Deliberately exposes ONLY whether a Super Admin already exists—never leaks
   * whether SUPER_ADMIN_CLAIM_SECRET is set or valid.
   */
  async getBootstrapStatus(): Promise<BootstrapStatusDTO> {
    const superAdminExists = await this.profiles.hasSuperAdmin();
    return {
      superAdminExists,
      claimAvailable: !superAdminExists,
    };
  }

  /**
   * Executes the one-time, password-verified, constant-time-secret-checked,
   * database-atomic Super Admin ownership claim.
   */
  async claimOwnership(input: ClaimSuperAdminInput): Promise<ClaimSuperAdminResultDTO> {
    const { authenticatedProfile, password, claimSecret, ipAddress } = input;

    // 1. Ensure claim feature is enabled on server
    if (!this.config.isSuperAdminClaimEnabled || !this.config.superAdminClaimSecret) {
      await this.audits.record({
        actorId: authenticatedProfile.id,
        action: 'SUPER_ADMIN_CLAIM_REJECTED_DISABLED',
        resourceType: 'user_profiles',
        resourceId: authenticatedProfile.id,
        status: 'BLOCKED',
        ipAddress: ipAddress ?? null,
      });

      throw AppError.forbidden(
        'Super Admin ownership claim is disabled on this server.',
        'CLAIM_DISABLED'
      );
    }

    // 2. Reject suspended accounts immediately
    if (authenticatedProfile.is_suspended) {
      throw AppError.forbidden(
        'Suspended accounts cannot claim Super Admin ownership.',
        'ACCOUNT_SUSPENDED'
      );
    }

    // 3. Fast pre-flight check (atomic database lock below still enforces under concurrency)
    const alreadyClaimed = await this.profiles.hasSuperAdmin();
    if (alreadyClaimed) {
      await this.audits.record({
        actorId: authenticatedProfile.id,
        action: 'SUPER_ADMIN_CLAIM_REJECTED_ALREADY_CLAIMED',
        resourceType: 'user_profiles',
        resourceId: authenticatedProfile.id,
        status: 'BLOCKED',
        ipAddress: ipAddress ?? null,
      });

      throw AppError.conflict(
        'Platform Super Admin has already been claimed. Further claims are permanently locked.',
        'SUPER_ADMIN_ALREADY_CLAIMED'
      );
    }

    // 4. Verify claim secret in constant time BEFORE checking password or touching DB
    const isSecretValid = timingSafeSecretEqual(
      claimSecret.trim(),
      this.config.superAdminClaimSecret
    );

    if (!isSecretValid) {
      await this.audits.record({
        actorId: authenticatedProfile.id,
        action: 'SUPER_ADMIN_CLAIM_REJECTED_INVALID_SECRET',
        resourceType: 'user_profiles',
        resourceId: authenticatedProfile.id,
        status: 'BLOCKED',
        ipAddress: ipAddress ?? null,
      });

      throw AppError.unauthorized(
        'Invalid Super Admin claim credentials.',
        'INVALID_CLAIM_CREDENTIALS'
      );
    }

    // 5. Re-authenticate the logged-in user's password against Supabase Auth
    const isPasswordValid = await this.auth.verifyUserPassword(
      authenticatedProfile.email,
      password
    );

    if (!isPasswordValid) {
      await this.audits.record({
        actorId: authenticatedProfile.id,
        action: 'SUPER_ADMIN_CLAIM_REJECTED_INVALID_PASSWORD',
        resourceType: 'user_profiles',
        resourceId: authenticatedProfile.id,
        status: 'BLOCKED',
        ipAddress: ipAddress ?? null,
      });

      throw AppError.unauthorized(
        'Invalid Super Admin claim credentials.',
        'INVALID_CLAIM_CREDENTIALS'
      );
    }

    // 6. Execute atomic PostgreSQL SECURITY DEFINER RPC (advisory lock + unique index)
    const { data, error } = await this.adminClient.rpc('claim_super_admin_atomic', {
      p_user_id: authenticatedProfile.id,
      p_ip_address: ipAddress ?? null,
    });

    if (error) {
      const msg = error.message || '';
      if (
        msg.includes('SUPER_ADMIN_ALREADY_CLAIMED') ||
        msg.includes('idx_single_super_admin') ||
        msg.includes('duplicate key')
      ) {
        throw AppError.conflict(
          'Platform Super Admin has already been claimed. Further claims are permanently locked.',
          'SUPER_ADMIN_ALREADY_CLAIMED'
        );
      }

      throw AppError.internal(
        'Unable to complete Super Admin ownership claim.',
        'SUPER_ADMIN_CLAIM_FAILED'
      );
    }

    const row = Array.isArray(data) ? data[0] : data;
    const updatedProfile = await this.profiles.findUserProfileByIdAdmin(authenticatedProfile.id);

    if (!updatedProfile || updatedProfile.role !== 'SUPER_ADMIN') {
      throw AppError.internal(
        'Super Admin role verification failed after atomic claim.',
        'SUPER_ADMIN_VERIFICATION_FAILED'
      );
    }

    return {
      user: toAuthenticatedUserDTO(updatedProfile),
      claimedAt: row?.claimed_at ?? updatedProfile.updated_at,
    };
  }
}

export const superAdminClaimService = new SuperAdminClaimService();
