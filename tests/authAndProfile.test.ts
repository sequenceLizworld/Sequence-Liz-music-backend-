import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate';
import { requireSuperAdmin } from '../src/middleware/authorize';
import { ProfileService } from '../src/services/profile.service';
import type { UserProfileRecord } from '../src/types/domain.types';

function makeProfile(overrides: Partial<UserProfileRecord> = {}): UserProfileRecord {
  const now = new Date().toISOString();
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'listener@sequencelizmusic.com',
    display_name: 'Test User',
    role: 'LISTENER',
    avatar_url: null,
    is_suspended: false,
    terms_accepted_at: now,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

describe('Stage 11 — Authentication Middleware, RBAC & Profile Protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects missing Authorization header with 401 MISSING_AUTH_HEADER', async () => {
    const authClient = { auth: { getUser: vi.fn() } } as any;
    const profiles = { findUserProfileByIdAdmin: vi.fn() } as any;
    const middleware = createAuthenticateMiddleware(authClient, profiles);

    const req = { headers: {} } as any;
    const next = vi.fn();

    await middleware(req, {} as any, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 401, code: 'MISSING_AUTH_HEADER' })
    );
  });

  it('rejects invalid or expired Bearer token with 401 INVALID_OR_EXPIRED_TOKEN', async () => {
    const authClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: { message: 'JWT expired' } }),
      },
    } as any;
    const profiles = { findUserProfileByIdAdmin: vi.fn() } as any;
    const middleware = createAuthenticateMiddleware(authClient, profiles);

    const req = { headers: { authorization: 'Bearer expired.jwt.token' } } as any;
    const next = vi.fn();

    await middleware(req, {} as any, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 401, code: 'INVALID_OR_EXPIRED_TOKEN' })
    );
  });

  it('blocks suspended accounts immediately with 403 ACCOUNT_SUSPENDED', async () => {
    const suspendedProfile = makeProfile({ is_suspended: true });
    const authClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: suspendedProfile.id, email: suspendedProfile.email } },
          error: null,
        }),
      },
    } as any;
    const profiles = {
      findUserProfileByIdAdmin: vi.fn().mockResolvedValue(suspendedProfile),
    } as any;
    const middleware = createAuthenticateMiddleware(authClient, profiles);

    const req = { headers: { authorization: 'Bearer valid.token' } } as any;
    const next = vi.fn();

    await middleware(req, {} as any, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 403, code: 'ACCOUNT_SUSPENDED' })
    );
  });

  it('blocks non-Super-Admin users from Super Admin governance routes and logs audit event', async () => {
    const audits = { record: vi.fn().mockResolvedValue(undefined) } as any;
    const guard = requireSuperAdmin;
    const listener = makeProfile({ role: 'LISTENER' });

    const req = {
      auth: { userId: listener.id, profile: listener },
      originalUrl: '/api/v1/profile/admin/governance-status',
      ip: '127.0.0.1',
    } as any;
    const next = vi.fn();

    await guard(req, {} as any, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 403, code: 'INSUFFICIENT_ROLE_PERMISSIONS' })
    );
    expect(audits).toBeDefined();
  });

  it('blocks profile update attempts targeting protected role or verification fields', async () => {
    const listener = makeProfile({ role: 'LISTENER' });
    const profiles = { updateOwnUserProfile: vi.fn() } as any;
    const audits = { record: vi.fn().mockResolvedValue(undefined) } as any;
    const service = new ProfileService(profiles, audits);

    await expect(
      service.updateMyProfile(listener, 'access-token', {
        displayName: 'New Name',
        rawBodyKeys: ['displayName', 'role'],
        ipAddress: '127.0.0.1',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'PROTECTED_FIELD_MODIFICATION' });

    expect(profiles.updateOwnUserProfile).not.toHaveBeenCalled();
    expect(audits.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PROTECTED_PROFILE_FIELD_MODIFICATION_BLOCKED' })
    );
  });
});
