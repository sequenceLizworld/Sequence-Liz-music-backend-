import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, type AppEnv } from '../config/env';
import { logger } from '../utils/logger';

const SERVER_AUTH_OPTIONS = {
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
} as const;

export interface SupabaseClients {
  /**
   * Privileged server client (bypasses RLS).
   * Restrict usage strictly to trusted backend governance, auth.admin operations,
   * atomic Super Admin claim RPC, and append-only audit logging.
   */
  supabaseAdmin: SupabaseClient;

  /**
   * Public / authentication-verification client (enforces RLS).
   * Used for non-privileged auth operations and public-view queries.
   */
  supabaseAuth: SupabaseClient;

  /**
   * Creates an ephemeral, per-request Supabase client bound to a verified user JWT
   * so all PostgREST queries strictly execute under that user's RLS policies.
   */
  createUserScopedClient: (accessToken: string) => SupabaseClient;
}

export function createSupabaseClients(config: AppEnv = env): SupabaseClients {
  const supabaseAdmin = createClient(config.supabaseUrl, config.supabaseSecretKey, {
    auth: SERVER_AUTH_OPTIONS,
    global: {
      headers: {
        'X-Client-Info': 'sequence-liz-music-backend/admin',
      },
    },
  });

  const supabaseAuth = createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: SERVER_AUTH_OPTIONS,
    global: {
      headers: {
        'X-Client-Info': 'sequence-liz-music-backend/auth',
      },
    },
  });

  const createUserScopedClient = (accessToken: string): SupabaseClient => {
    const cleanToken = accessToken.trim();
    if (!cleanToken) {
      throw new Error('Cannot create user-scoped Supabase client without an access token.');
    }

    return createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: SERVER_AUTH_OPTIONS,
      global: {
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          'X-Client-Info': 'sequence-liz-music-backend/user-scoped',
        },
      },
    });
  };

  return {
    supabaseAdmin,
    supabaseAuth,
    createUserScopedClient,
  };
}

const defaultClients = createSupabaseClients(env);

export const supabaseAdmin = defaultClients.supabaseAdmin;
export const supabaseAuth = defaultClients.supabaseAuth;
export const createUserScopedClient = defaultClients.createUserScopedClient;

export interface SupabaseConnectionCheckResult {
  ok: boolean;
  projectUrl: string;
  authClientReachable: boolean;
  adminClientReachable: boolean;
  tablesVerified: string[];
  errors: string[];
}

const REQUIRED_PHASE1_TABLES = ['user_profiles', 'artist_profiles', 'audit_logs'] as const;

/**
 * Safely verifies connectivity for both the publishable/auth client and privileged
 * server client without mutating data or leaking credentials in logs/errors.
 */
export async function checkSupabaseConnection(
  clients: Pick<SupabaseClients, 'supabaseAdmin' | 'supabaseAuth'> = defaultClients,
  projectUrl: string = env.supabaseUrl
): Promise<SupabaseConnectionCheckResult> {
  const errors: string[] = [];
  const tablesVerified: string[] = [];
  let authClientReachable = false;
  let adminClientReachable = false;

  // 1. Verify publishable/auth client against safe public projection view (RLS enforced)
  try {
    const { error: publicViewError } = await clients.supabaseAuth
      .from('public_user_profiles')
      .select('id', { count: 'exact', head: true });

    if (publicViewError) {
      errors.push(`Auth client check (public_user_profiles): ${publicViewError.message}`);
    } else {
      authClientReachable = true;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown auth client network error';
    errors.push(`Auth client connection failed: ${message}`);
  }

  // 2. Verify privileged server client against required Phase 1 tables (read-only HEAD queries)
  for (const table of REQUIRED_PHASE1_TABLES) {
    try {
      const { error } = await clients.supabaseAdmin
        .from(table)
        .select('*', { count: 'exact', head: true });

      if (error) {
        errors.push(`Admin client table check (${table}): ${error.message}`);
      } else {
        tablesVerified.push(table);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown admin client network error';
      errors.push(`Admin client connection failed (${table}): ${message}`);
    }
  }

  adminClientReachable = tablesVerified.length === REQUIRED_PHASE1_TABLES.length;

  const ok = authClientReachable && adminClientReachable && errors.length === 0;

  if (!ok) {
    logger.warn('Supabase connection check reported issues', {
      projectUrl,
      authClientReachable,
      adminClientReachable,
      tablesVerified,
      errorCount: errors.length,
    });
  }

  return {
    ok,
    projectUrl,
    authClientReachable,
    adminClientReachable,
    tablesVerified,
    errors,
  };
                        }
