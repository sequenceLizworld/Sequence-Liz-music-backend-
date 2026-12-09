export type UserRole = 'LISTENER' | 'ARTIST' | 'SUPER_ADMIN';

export type ArtistBadgeTier = 'NONE' | 'ORANGE' | 'BLUE' | 'SUPER_ADMIN';

export type AuditStatus = 'SUCCESS' | 'BLOCKED' | 'FAILED';

export interface UserProfileRecord {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  avatar_url: string | null;
  is_suspended: boolean;
  terms_accepted_at: string;
  created_at: string;
  updated_at: string;
}

export interface PublicUserProfileRecord {
  id: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  created_at: string;
}

export interface ArtistProfileRecord {
  user_id: string;
  artist_display_name: string;
  account_type: string;
  bio: string;
  cover_banner_url: string | null;
  genres: string[];
  location: string;
  social_links: Record<string, string>;
  follower_count: number;
  badge_tier: ArtistBadgeTier;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Frontend-compatible camelCase user profile projection returned by
 * GET /api/v1/auth/me and GET /api/v1/profile/me.
 */
export interface AuthenticatedUserDTO {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  avatarUrl: string | null;
  isSuspended: boolean;
  termsAcceptedAt: string;
  createdAt: string;
}

export interface AuthSessionResponseDTO {
  user: AuthenticatedUserDTO;
  artistProfile: ArtistProfileRecord | null;
  session?: {
    accessToken: string;
    refreshToken: string;
    expiresAt: number | null;
  };
}

export function toAuthenticatedUserDTO(record: UserProfileRecord): AuthenticatedUserDTO {
  return {
    id: record.id,
    email: record.email,
    displayName: record.display_name,
    role: record.role,
    avatarUrl: record.avatar_url,
    isSuspended: record.is_suspended,
    termsAcceptedAt: record.terms_accepted_at,
    createdAt: record.created_at,
  };
  }
