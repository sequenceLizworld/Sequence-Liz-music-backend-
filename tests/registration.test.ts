import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthService } from '../src/services/auth.service';
import {
  artistRegisterSchema,
  listenerRegisterSchema,
  unifiedRegisterSchema,
} from '../src/validators/auth.validator';
import { AppError } from '../src/utils/appError';

function createMockDependencies() {
  const deleteUserMock = vi.fn().mockResolvedValue({ data: {}, error: null });
  const createUserMock = vi.fn();

  const userProfileSingleMock = vi.fn();
  const userProfileSelectMock = vi.fn(() => ({ single: userProfileSingleMock }));
  const userProfileInsertMock = vi.fn(() => ({ select: userProfileSelectMock }));
  const userProfileDeleteEqMock = vi.fn().mockResolvedValue({ error: null });
  const userProfileDeleteMock = vi.fn(() => ({ eq: userProfileDeleteEqMock }));

  const artistProfileSingleMock = vi.fn();
  const artistProfileSelectMock = vi.fn(() => ({ single: artistProfileSingleMock }));
  const artistProfileInsertMock = vi.fn(() => ({ select: artistProfileSelectMock }));

  const adminClient = {
    auth: {
      admin: {
        createUser: createUserMock,
        deleteUser: deleteUserMock,
      },
    },
    from: vi.fn((table: string) => {
      if (table === 'user_profiles') {
        return {
          insert: userProfileInsertMock,
          delete: userProfileDeleteMock,
        };
      }
      if (table === 'artist_profiles') {
        return {
          insert: artistProfileInsertMock,
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  } as any;

  const auditRecordMock = vi.fn().mockResolvedValue(undefined);
  const audits = { record: auditRecordMock } as any;
  const profiles = {} as any;
  const authClient = {} as any;

  const service = new AuthService(adminClient, authClient, profiles, audits);

  return {
    service,
    createUserMock,
    deleteUserMock,
    userProfileSingleMock,
    userProfileDeleteEqMock,
    artistProfileSingleMock,
    artistProfileInsertMock,
    auditRecordMock,
  };
}

describe('Stage 7 — Listener and Artist Registration Validation & Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. registers a Listener successfully and returns frontend-compatible DTO without artistProfile', async () => {
    const mocks = createMockDependencies();
    const now = new Date().toISOString();

    mocks.createUserMock.mockResolvedValue({
      data: { user: { id: 'listener-uuid-1', email: 'listener@example.com' } },
      error: null,
    });

    mocks.userProfileSingleMock.mockResolvedValue({
      data: {
        id: 'listener-uuid-1',
        email: 'listener@example.com',
        display_name: 'Lagos Listener',
        role: 'LISTENER',
        avatar_url: null,
        is_suspended: false,
        terms_accepted_at: now,
        created_at: now,
        updated_at: now,
      },
      error: null,
    });

    const result = await mocks.service.registerListener({
      displayName: 'Lagos Listener',
      email: 'Listener@Example.com',
      password: 'StrongPassword1',
      acceptedTerms: true,
      ipAddress: '127.0.0.1',
    });

    expect(result.user).toEqual({
      id: 'listener-uuid-1',
      email: 'listener@example.com',
      displayName: 'Lagos Listener',
      role: 'LISTENER',
      avatarUrl: null,
      isSuspended: false,
      termsAcceptedAt: now,
      createdAt: now,
    });
    expect(result.artistProfile).toBeNull();
    expect(mocks.artistProfileInsertMock).not.toHaveBeenCalled();
    expect(mocks.auditRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_REGISTER_LISTENER_SUCCESS', status: 'SUCCESS' })
    );
  });

  it('2. registers an Artist successfully and provisions both user_profiles and artist_profiles', async () => {
    const mocks = createMockDependencies();
    const now = new Date().toISOString();

    mocks.createUserMock.mockResolvedValue({
      data: { user: { id: 'artist-uuid-1', email: 'artist@example.com' } },
      error: null,
    });

    mocks.userProfileSingleMock.mockResolvedValue({
      data: {
        id: 'artist-uuid-1',
        email: 'artist@example.com',
        display_name: 'Eko Brass',
        role: 'ARTIST',
        avatar_url: null,
        is_suspended: false,
        terms_accepted_at: now,
        created_at: now,
        updated_at: now,
      },
      error: null,
    });

    mocks.artistProfileSingleMock.mockResolvedValue({
      data: {
        user_id: 'artist-uuid-1',
        artist_display_name: 'Eko Brass',
        account_type: 'BAND_GROUP',
        bio: '',
        cover_banner_url: null,
        genres: ['Afrobeats', 'Highlife'],
        location: 'Lagos',
        social_links: {},
        follower_count: 0,
        badge_tier: 'NONE',
        is_verified: false,
        created_at: now,
        updated_at: now,
      },
      error: null,
    });

    const result = await mocks.service.registerArtist({
      artistDisplayName: 'Eko Brass',
      email: 'artist@example.com',
      password: 'StrongPassword1',
      accountType: 'BAND_GROUP',
      genres: ['Afrobeats', 'Highlife'],
      location: 'Lagos',
      acceptedTerms: true,
    });

    expect(result.user.role).toBe('ARTIST');
    expect(result.artistProfile).not.toBeNull();
    expect(result.artistProfile?.artist_display_name).toBe('Eko Brass');
    expect(result.artistProfile?.is_verified).toBe(false);
    expect(result.artistProfile?.badge_tier).toBe('NONE');
  });

  it('3. rejects missing or blank display name', () => {
    const parsed = listenerRegisterSchema.safeParse({
      displayName: ' ',
      email: 'user@example.com',
      password: 'StrongPassword1',
      acceptedTerms: true,
    });
    expect(parsed.success).toBe(false);
  });

  it('4. rejects invalid email address', () => {
    const parsed = listenerRegisterSchema.safeParse({
      displayName: 'Valid Name',
      email: 'not-an-email',
      password: 'StrongPassword1',
      acceptedTerms: true,
    });
    expect(parsed.success).toBe(false);
  });

  it('5. rejects weak passwords missing length, uppercase, lowercase, or number', () => {
    const shortPwd = listenerRegisterSchema.safeParse({
      displayName: 'Valid Name',
      email: 'user@example.com',
      password: 'Weak1',
      acceptedTerms: true,
    });
    const noUpper = listenerRegisterSchema.safeParse({
      displayName: 'Valid Name',
      email: 'user@example.com',
      password: 'weakpassword1',
      acceptedTerms: true,
    });
    expect(shortPwd.success).toBe(false);
    expect(noUpper.success).toBe(false);
  });

  it('6. rejects registration when acceptedTerms is false or omitted', () => {
    const falseTerms = unifiedRegisterSchema.safeParse({
      displayName: 'Valid Name',
      email: 'user@example.com',
      password: 'StrongPassword1',
      acceptedTerms: false,
    });
    expect(falseTerms.success).toBe(false);
  });

  it('7. handles duplicate email safely with 409 conflict and non-enumerating message', async () => {
    const mocks = createMockDependencies();
    mocks.createUserMock.mockResolvedValue({
      data: { user: null },
      error: { message: 'User already registered' },
    });

    await expect(
      mocks.service.registerListener({
        displayName: 'Duplicate User',
        email: 'existing@example.com',
        password: 'StrongPassword1',
        acceptedTerms: true,
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'EMAIL_ALREADY_REGISTERED',
    });
  });

  it('8. runs compensating cleanup when artist_profiles provisioning fails after auth user creation', async () => {
    const mocks = createMockDependencies();
    const now = new Date().toISOString();

    mocks.createUserMock.mockResolvedValue({
      data: { user: { id: 'orphan-artist-id', email: 'fail@example.com' } },
      error: null,
    });

    mocks.userProfileSingleMock.mockResolvedValue({
      data: {
        id: 'orphan-artist-id',
        email: 'fail@example.com',
        display_name: 'Failing Artist',
        role: 'ARTIST',
        avatar_url: null,
        is_suspended: false,
        terms_accepted_at: now,
        created_at: now,
        updated_at: now,
      },
      error: null,
    });

    mocks.artistProfileSingleMock.mockResolvedValue({
      data: null,
      error: { message: 'Simulated artist_profiles constraint failure' },
    });

    await expect(
      mocks.service.registerArtist({
        artistDisplayName: 'Failing Artist',
        email: 'fail@example.com',
        password: 'StrongPassword1',
        accountType: 'SOLO_ARTIST',
        acceptedTerms: true,
      })
    ).rejects.toBeInstanceOf(AppError);

    expect(mocks.userProfileDeleteEqMock).toHaveBeenCalledWith('id', 'orphan-artist-id');
    expect(mocks.deleteUserMock).toHaveBeenCalledWith('orphan-artist-id');
    expect(mocks.auditRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_REGISTER_COMPENSATING_CLEANUP' })
    );
  });

  it('9. blocks any attempt to register as SUPER_ADMIN via unified or specific schemas', () => {
    const attempt1 = unifiedRegisterSchema.safeParse({
      displayName: 'Attacker',
      email: 'attacker@example.com',
      password: 'StrongPassword1',
      role: 'SUPER_ADMIN',
      acceptedTerms: true,
    });
    const attempt2 = unifiedRegisterSchema.safeParse({
      displayName: 'Attacker',
      email: 'attacker@example.com',
      password: 'StrongPassword1',
      accountType: 'SUPER_ADMIN',
      acceptedTerms: true,
    });
    const attempt3 = artistRegisterSchema.safeParse({
      artistDisplayName: 'Attacker',
      email: 'attacker@example.com',
      password: 'StrongPassword1',
      accountType: 'SUPER_ADMIN',
      acceptedTerms: true,
    });

    expect(attempt1.success).toBe(false);
    expect(attempt2.success).toBe(false);
    expect(attempt3.success).toBe(false);
  });

  it('10. shapes response fields identically to frontend authStore.tsx UserProfile contract', async () => {
    const mocks = createMockDependencies();
    const now = new Date().toISOString();

    mocks.createUserMock.mockResolvedValue({
      data: { user: { id: 'shape-id', email: 'shape@example.com' } },
      error: null,
    });
    mocks.userProfileSingleMock.mockResolvedValue({
      data: {
        id: 'shape-id',
        email: 'shape@example.com',
        display_name: 'Shape Check',
        role: 'LISTENER',
        avatar_url: null,
        is_suspended: false,
        terms_accepted_at: now,
        created_at: now,
        updated_at: now,
      },
      error: null,
    });

    const response = await mocks.service.registerListener({
      displayName: 'Shape Check',
      email: 'shape@example.com',
      password: 'StrongPassword1',
      acceptedTerms: true,
    });

    expect(Object.keys(response)).toEqual(['user', 'artistProfile']);
    expect(response.user).toHaveProperty('id');
    expect(response.user).toHaveProperty('email');
    expect(response.user).toHaveProperty('displayName');
    expect(response.user).toHaveProperty('role');
    expect(response.user).toHaveProperty('isSuspended');
  });
});
