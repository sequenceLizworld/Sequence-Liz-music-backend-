import { auditRepository, type AuditRepository } from '../repositories/audit.repository';
import {
  profileRepository,
  type ProfileRepository,
  type UpdateOwnArtistProfilePatch,
  type UpdateOwnUserProfilePatch,
} from '../repositories/profile.repository';
import {
  toAuthenticatedUserDTO,
  type ArtistProfileRecord,
  type AuthenticatedUserDTO,
  type PublicUserProfileRecord,
  type UserProfileRecord,
} from '../types/domain.types';
import { AppError } from '../utils/appError';

const PROTECTED_USER_FIELDS = new Set([
  'id',
  'email',
  'role',
  'is_suspended',
  'isSuspended',
  'terms_accepted_at',
  'termsAcceptedAt',
]);

const PROTECTED_ARTIST_FIELDS = new Set([
  'user_id',
  'userId',
  'follower_count',
  'followerCount',
  'badge_tier',
  'badgeTier',
  'is_verified',
  'isVerified',
]);

export interface UpdateMyProfileInput {
  displayName?: string;
  avatarUrl?: string | null;
  artistProfile?: {
    artistDisplayName?: string;
    accountType?: string;
    bio?: string;
    coverBannerUrl?: string | null;
    genres?: string[];
    location?: string;
    socialLinks?: Record<string, string>;
  };
  rawBodyKeys?: string[];
  ipAddress?: string | null;
}

export class ProfileService {
  constructor(
    private readonly profiles: ProfileRepository = profileRepository,
    private readonly audits: AuditRepository = auditRepository
  ) {}

  async getMyProfile(
    userId: string,
    accessToken: string
  ): Promise<{ user: AuthenticatedUserDTO; artistProfile: ArtistProfileRecord | null }> {
    const record = await this.profiles.findOwnUserProfile(userId, accessToken);
    if (!record) {
      throw AppError.notFound('User profile not found.', 'PROFILE_NOT_FOUND');
    }

    const artistProfile =
      record.role === 'ARTIST' ? await this.profiles.findArtistProfileByUserId(userId) : null;

    return {
      user: toAuthenticatedUserDTO(record),
      artistProfile,
    };
  }

  async getPublicProfile(
    userId: string
  ): Promise<{ profile: PublicUserProfileRecord; artistProfile: ArtistProfileRecord | null }> {
    const publicProfile = await this.profiles.findPublicUserProfile(userId);
    if (!publicProfile) {
      throw AppError.notFound('Public user profile not found.', 'PUBLIC_PROFILE_NOT_FOUND');
    }

    const artistProfile =
      publicProfile.role === 'ARTIST'
        ? await this.profiles.findArtistProfileByUserId(userId)
        : null;

    return {
      profile: publicProfile,
      artistProfile,
    };
  }

  async updateMyProfile(
    currentProfile: UserProfileRecord,
    accessToken: string,
    input: UpdateMyProfileInput
  ): Promise<{ user: AuthenticatedUserDTO; artistProfile: ArtistProfileRecord | null }> {
    // Reject explicit attempts to modify protected governance columns
    if (input.rawBodyKeys) {
      for (const key of input.rawBodyKeys) {
        if (PROTECTED_USER_FIELDS.has(key) || PROTECTED_ARTIST_FIELDS.has(key)) {
          await this.audits.record({
            actorId: currentProfile.id,
            action: 'PROTECTED_PROFILE_FIELD_MODIFICATION_BLOCKED',
            resourceType: 'user_profiles',
            resourceId: currentProfile.id,
            status: 'BLOCKED',
            ipAddress: input.ipAddress ?? null,
            metadata: { attemptedField: key },
          });

          throw AppError.forbidden(
            `Field "${key}" is system-managed and cannot be modified by users.`,
            'PROTECTED_FIELD_MODIFICATION'
          );
        }
      }
    }

    let updatedUser = currentProfile;
    const userPatch: UpdateOwnUserProfilePatch = {};

    if (input.displayName !== undefined) {
      userPatch.display_name = input.displayName.trim();
    }
    if (input.avatarUrl !== undefined) {
      userPatch.avatar_url = input.avatarUrl;
    }

    if (Object.keys(userPatch).length > 0) {
      updatedUser = await this.profiles.updateOwnUserProfile(
        currentProfile.id,
        accessToken,
        userPatch
      );
    }

    let updatedArtistProfile: ArtistProfileRecord | null = null;

    if (input.artistProfile) {
      if (updatedUser.role !== 'ARTIST') {
        throw AppError.forbidden(
          'Only accounts with ARTIST role can update artist profile details.',
          'ARTIST_ROLE_REQUIRED'
        );
      }

      const artistPatch: UpdateOwnArtistProfilePatch = {};
      if (input.artistProfile.artistDisplayName !== undefined) {
        artistPatch.artist_display_name = input.artistProfile.artistDisplayName.trim();
      }
      if (input.artistProfile.accountType !== undefined) {
        artistPatch.account_type = input.artistProfile.accountType.trim();
      }
      if (input.artistProfile.bio !== undefined) {
        artistPatch.bio = input.artistProfile.bio;
      }
      if (input.artistProfile.coverBannerUrl !== undefined) {
        artistPatch.cover_banner_url = input.artistProfile.coverBannerUrl;
      }
      if (input.artistProfile.genres !== undefined) {
        artistPatch.genres = input.artistProfile.genres;
      }
      if (input.artistProfile.location !== undefined) {
        artistPatch.location = input.artistProfile.location.trim();
      }
      if (input.artistProfile.socialLinks !== undefined) {
        artistPatch.social_links = input.artistProfile.socialLinks;
      }

      if (Object.keys(artistPatch).length > 0) {
        updatedArtistProfile = await this.profiles.updateOwnArtistProfile(
          currentProfile.id,
          accessToken,
          artistPatch
        );
      } else {
        updatedArtistProfile = await this.profiles.findArtistProfileByUserId(currentProfile.id);
      }
    } else if (updatedUser.role === 'ARTIST') {
      updatedArtistProfile = await this.profiles.findArtistProfileByUserId(currentProfile.id);
    }

    await this.audits.record({
      actorId: currentProfile.id,
      action: 'PROFILE_UPDATED',
      resourceType: 'user_profiles',
      resourceId: currentProfile.id,
      status: 'SUCCESS',
      ipAddress: input.ipAddress ?? null,
    });

    return {
      user: toAuthenticatedUserDTO(updatedUser),
      artistProfile: updatedArtistProfile,
    };
  }
}

export const profileService = new ProfileService();
