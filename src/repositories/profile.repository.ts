import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserScopedClient, supabaseAdmin, supabaseAuth } from '../db/supabase';
import type {
  ArtistProfileRecord,
  PublicUserProfileRecord,
  UserProfileRecord,
} from '../types/domain.types';
import { AppError } from '../utils/appError';

export interface UpdateOwnUserProfilePatch {
  display_name?: string;
  avatar_url?: string | null;
}

export interface UpdateOwnArtistProfilePatch {
  artist_display_name?: string;
  account_type?: string;
  bio?: string;
  cover_banner_url?: string | null;
  genres?: string[];
  location?: string;
  social_links?: Record<string, string>;
}

export class ProfileRepository {
  constructor(
    private readonly adminClient: SupabaseClient = supabaseAdmin,
    private readonly authClient: SupabaseClient = supabaseAuth,
    private readonly userClientFactory: (token: string) => SupabaseClient = createUserScopedClient
  ) {}

  /**
   * Reads the authenticated user's own profile through a user-scoped RLS client.
   */
  async findOwnUserProfile(userId: string, accessToken: string): Promise<UserProfileRecord | null> {
    const scoped = this.userClientFactory(accessToken);
    const { data, error } = await scoped
      .from('user_profiles')
      .select('id, email, display_name, role, avatar_url, is_suspended, terms_accepted_at, created_at, updated_at')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      throw AppError.internal(`Failed to load user profile: ${error.message}`, 'PROFILE_READ_ERROR');
    }

    return (data as UserProfileRecord | null) ?? null;
  }

  /**
   * Server-side lookup used by authentication middleware to verify suspension status
   * even if RLS blocks suspended updates.
   */
  async findUserProfileByIdAdmin(userId: string): Promise<UserProfileRecord | null> {
    const { data, error } = await this.adminClient
      .from('user_profiles')
      .select('id, email, display_name, role, avatar_url, is_suspended, terms_accepted_at, created_at, updated_at')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      throw AppError.internal(`Failed to query user profile: ${error.message}`, 'PROFILE_LOOKUP_ERROR');
    }

    return (data as UserProfileRecord | null) ?? null;
  }

  /**
   * Reads a user's artist profile (if role === 'ARTIST').
   */
  async findArtistProfileByUserId(userId: string): Promise<ArtistProfileRecord | null> {
    const { data, error } = await this.authClient
      .from('artist_profiles')
      .select(
        'user_id, artist_display_name, account_type, bio, cover_banner_url, genres, location, social_links, follower_count, badge_tier, is_verified, created_at, updated_at'
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw AppError.internal(`Failed to load artist profile: ${error.message}`, 'ARTIST_PROFILE_READ_ERROR');
    }

    return (data as ArtistProfileRecord | null) ?? null;
  }

  /**
   * Reads strictly non-private fields from public_user_profiles view (never exposes email).
   */
  async findPublicUserProfile(userId: string): Promise<PublicUserProfileRecord | null> {
    const { data, error } = await this.authClient
      .from('public_user_profiles')
      .select('id, display_name, avatar_url, role, created_at')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      throw AppError.internal(`Failed to load public profile: ${error.message}`, 'PUBLIC_PROFILE_READ_ERROR');
    }

    return (data as PublicUserProfileRecord | null) ?? null;
  }

  /**
   * Updates only safe user-editable fields through a user-scoped RLS client.
   * Database triggers additionally block any attempt to alter role, email, is_suspended, or terms_accepted_at.
   */
  async updateOwnUserProfile(
    userId: string,
    accessToken: string,
    patch: UpdateOwnUserProfilePatch
  ): Promise<UserProfileRecord> {
    const scoped = this.userClientFactory(accessToken);

    const { data, error } = await scoped
      .from('user_profiles')
      .update(patch)
      .eq('id', userId)
      .select('id, email, display_name, role, avatar_url, is_suspended, terms_accepted_at, created_at, updated_at')
      .single();

    if (error || !data) {
      throw AppError.badRequest(
        error?.message || 'Unable to update user profile.',
        'PROFILE_UPDATE_FAILED'
      );
    }

    return data as UserProfileRecord;
  }

  /**
   * Updates only safe artist-editable fields through a user-scoped RLS client.
   * Database triggers block changes to follower_count, badge_tier, or is_verified.
   */
  async updateOwnArtistProfile(
    userId: string,
    accessToken: string,
    patch: UpdateOwnArtistProfilePatch
  ): Promise<ArtistProfileRecord> {
    const scoped = this.userClientFactory(accessToken);

    const { data, error } = await scoped
      .from('artist_profiles')
      .update(patch)
      .eq('user_id', userId)
      .select(
        'user_id, artist_display_name, account_type, bio, cover_banner_url, genres, location, social_links, follower_count, badge_tier, is_verified, created_at, updated_at'
      )
      .single();

    if (error || !data) {
      throw AppError.badRequest(
        error?.message || 'Unable to update artist profile.',
        'ARTIST_PROFILE_UPDATE_FAILED'
      );
    }

    return data as ArtistProfileRecord;
  }

  /**
   * Checks whether the single Super Admin account already exists.
   */
  async hasSuperAdmin(): Promise<boolean> {
    const { count, error } = await this.adminClient
      .from('user_profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'SUPER_ADMIN');

    if (error) {
      throw AppError.internal(
        `Failed to verify Super Admin status: ${error.message}`,
        'BOOTSTRAP_STATUS_ERROR'
      );
    }

    return (count ?? 0) > 0;
  }
}

export const profileRepository = new ProfileRepository();
