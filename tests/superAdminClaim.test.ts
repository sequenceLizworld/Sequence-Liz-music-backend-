import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SuperAdminClaimService } from '../src/services/superAdminClaim.service';
import { AuthController } from '../src/controllers/auth.controller';
import type { UserProfileRecord } from '../src/types/domain.types';

const VALID_SECRET = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0';

function makeUserProfile(overrides: Partial<UserProfileRecord> = {}): UserProfileRecord {
  const now = new Date().toISOString();
  return {
    id: 'owner-user-uuid',
    email: 'owner@sequencelizmusic.com',
    display_name: 'Platform Owner',
    role: 'LISTENER',
    avatar_url: null,
    is_suspended: false,
    terms_accepted_at: now,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

describe('Stage 8 — One-Time Super Admin Claim & Ownership Protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. claims Super Admin atomically on first valid authenticated request', async () => {
    const profileBefore = makeUserProfile();
    const profileAfter = makeUserProfile({ role: 'SUPER_ADMIN' });

    let claimed = false;

    const profiles = {
      hasSuperAdmin: vi.fn(async () => claimed),
      findUserProfileByIdAdmin: vi.fn(async () => (claimed ? profileAfter : profileBefore)),
    } as any;

    const audits = { record: vi.fn().mockResolvedValue(undefined) } as any;
    const auth = { verifyUserPassword: vi.fn().mockResolvedValue(true) } as any;
    const adminClient = {
      rpc: vi.fn(async () => {
        claimed = true;
        return {
          data: [{ user_id: profileBefore.id, role: 'SUPER_ADMIN', claimed_at: profileAfter.updated_at }],
          error: null,
        };
      }),
    } as any;

    const service = new SuperAdminClaimService(adminClient, profiles, audits, auth, {
      superAdminClaimSecret: VALID_SECRET,
      isSuperAdminClaimEnabled: true,
    });

    const result = await service.claimOwnership({
      authenticatedProfile: profileBefore,
      password: 'OwnerPassword123',
      claimSecret: VALID_SECRET,
      ipAddress: '127.0.0.1',
    });

    expect(result.user.role).toBe('SUPER_ADMIN');
    expect(adminClient.rpc).toHaveBeenCalledWith('claim_super_admin_atomic', {
      p_user_id: profileBefore.id,
      p_ip_address: '127.0.0.1',
    });

    const bootstrapAfter = await service.getBootstrapStatus();
    expect(bootstrapAfter).toEqual({ superAdminExists: true, claimAvailable: false });
  });

  it('2. rejects incorrect claim secret without calling password verification or database RPC', async () => {
    const profiles = { hasSuperAdmin: vi.fn().mockResolvedValue(false) } as any;
    const audits = { record: vi.fn().mockResolvedValue(undefined) } as any;
    const auth = { verifyUserPassword: vi.fn() } as any;
    const adminClient = { rpc: vi.fn() } as any;

    const service = new SuperAdminClaimService(adminClient, profiles, audits, auth, {
      superAdminClaimSecret: VALID_SECRET,
      isSuperAdminClaimEnabled: true,
    });

    await expect(
      service.claimOwnership({
        authenticatedProfile: makeUserProfile(),
        password: 'OwnerPassword123',
        claimSecret: 'wrong-secret-value',
      })
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CLAIM_CREDENTIALS' });

    expect(auth.verifyUserPassword).not.toHaveBeenCalled();
    expect(adminClient.rpc).not.toHaveBeenCalled();
    expect(audits.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUPER_ADMIN_CLAIM_REJECTED_INVALID_SECRET', status: 'BLOCKED' })
    );
  });

  it('3. rejects incorrect password without calling database claim RPC', async () => {
    const profiles = { hasSuperAdmin: vi.fn().mockResolvedValue(false) } as any;
    const audits = { record: vi.fn().mockResolvedValue(undefined) } as any;
    const auth = { verifyUserPassword: vi.fn().mockResolvedValue(false) } as any;
    const adminClient = { rpc: vi.fn() } as any;

    const service = new SuperAdminClaimService(adminClient, profiles, audits, auth, {
      superAdminClaimSecret: VALID_SECRET,
      isSuperAdminClaimEnabled: true,
    });

    await expect(
      service.claimOwnership({
        authenticatedProfile: makeUserProfile(),
        password: 'WrongPassword999',
        claimSecret: VALID_SECRET,
      })
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CLAIM_CREDENTIALS' });

    expect(adminClient.rpc).not.toHaveBeenCalled();
    expect(audits.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SUPER_ADMIN_CLAIM_REJECTED_INVALID_PASSWORD', status: 'BLOCKED' })
    );
  });

  it('4. rejects unauthenticated claim attempt at controller boundary', async () => {
    const controller = new AuthController({} as any, {} as any);
    const req = { body: { password: 'Password123', claimSecret: VALID_SECRET } } as any;
    const res = {} as any;
    const next = vi.fn();

    await controller.claimSuperAdmin(req, res, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 401, code: 'UNAUTHENTICATED_CLAIM_ATTEMPT' })
    );
  });

  it('5. permanently rejects second claim attempt after Super Admin is already claimed', async () => {
    const profiles = { hasSuperAdmin: vi.fn().mockResolvedValue(true) } as any;
    const audits = { record: vi.fn().mockResolvedValue(undefined) } as any;
    const auth = { verifyUserPassword: vi.fn() } as any;
    const adminClient = { rpc: vi.fn() } as any;

    const service = new SuperAdminClaimService(adminClient, profiles, audits, auth, {
      superAdminClaimSecret: VALID_SECRET,
      isSuperAdminClaimEnabled: true,
    });

    await expect(
      service.claimOwnership({
        authenticatedProfile: makeUserProfile({ id: 'second-user-uuid', email: 'second@example.com' }),
        password: 'SecondPassword123',
        claimSecret: VALID_SECRET,
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'SUPER_ADMIN_ALREADY_CLAIMED' });

    expect(adminClient.rpc).not.toHaveBeenCalled();
  });

  it('6. allows strictly one winner under concurrent claim attempts', async () => {
    let dbLockClaimed = false;
    const user1 = makeUserProfile({ id: 'user-1', email: 'u1@example.com' });
    const user2 = makeUserProfile({ id: 'user-2', email: 'u2@example.com' });

    const profiles = {
      hasSuperAdmin: vi.fn(async () => dbLockClaimed),
      findUserProfileByIdAdmin: vi.fn(async (id: string) =>
        id === 'user-1' ? { ...user1, role: 'SUPER_ADMIN' } : user2
      ),
    } as any;

    const audits = { record: vi.fn().mockResolvedValue(undefined) } as any;
    const auth = { verifyUserPassword: vi.fn().mockResolvedValue(true) } as any;
    const adminClient = {
      rpc: vi.fn(async (_fn: string, params: { p_user_id: string }) => {
        if (dbLockClaimed) {
          return {
            data: null,
            error: { message: 'SUPER_ADMIN_ALREADY_CLAIMED: Platform Super Admin has already been claimed.' },
          };
        }
        dbLockClaimed = true;
        return {
          data: [{ user_id: params.p_user_id, role: 'SUPER_ADMIN', claimed_at: new Date().toISOString() }],
          error: null,
        };
      }),
    } as any;

    const service = new SuperAdminClaimService(adminClient, profiles, audits, auth, {
      superAdminClaimSecret: VALID_SECRET,
      isSuperAdminClaimEnabled: true,
    });

    const results = await Promise.allSettled([
      service.claimOwnership({ authenticatedProfile: user1, password: 'Pwd1', claimSecret: VALID_SECRET }),
      service.claimOwnership({ authenticatedProfile: user2, password: 'Pwd2', claimSecret: VALID_SECRET }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});
