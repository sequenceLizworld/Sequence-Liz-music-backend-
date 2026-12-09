import dotenv from 'dotenv';
import { z } from 'zod';
import { logger } from '../utils/logger';

dotenv.config();

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_PREFIX: z
    .string()
    .trim()
    .min(1)
    .refine((val) => val.startsWith('/'), {
      message: 'API_PREFIX must start with "/" (for example "/api/v1")',
    })
    .default('/api/v1'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  FRONTEND_URL: z
    .string()
    .trim()
    .url('FRONTEND_URL must be a valid origin URL (e.g. http://localhost:5173)')
    .default('http://localhost:5173'),
  CORS_ORIGINS: z.string().trim().optional().default(''),

  SUPABASE_URL: z
    .string()
    .trim()
    .url('SUPABASE_URL must be a valid HTTPS Supabase project URL')
    .refine((val) => val.startsWith('https://'), {
      message: 'SUPABASE_URL must use HTTPS',
    }),

  // Supports both new Supabase publishable keys (sb_publishable_...) and legacy anon JWT keys
  SUPABASE_PUBLISHABLE_KEY: z.string().trim().optional().default(''),
  SUPABASE_ANON_KEY: z.string().trim().optional().default(''),

  // Supports both new Supabase secret keys (sb_secret_...) and legacy service_role JWT keys
  SUPABASE_SECRET_KEY: z.string().trim().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().optional().default(''),

  // One-time Super Admin ownership claim secret (minimum 32 chars when configured)
  SUPER_ADMIN_CLAIM_SECRET: z.string().trim().optional().default(''),
});

export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  apiPrefix: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  frontendUrl: string;
  corsOrigins: string[];
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseSecretKey: string;
  superAdminClaimSecret: string;
  isSuperAdminClaimEnabled: boolean;
}

const KNOWN_UNSAFE_PLACEHOLDERS = new Set([
  'replace_with_min_32_char_random_secret',
  'replace_with_your_32_plus_char_secret',
  'changeme',
  'secret',
  'your_super_admin_claim_secret',
]);

export function validateEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = rawEnvSchema.safeParse(source);

  if (!parsed.success) {
    const fieldIssues = parsed.error.issues.map((issue) => ({
      variable: issue.path.join('.') || 'UNKNOWN',
      reason: issue.message,
    }));

    logger.error('Startup environment validation failed', { issues: fieldIssues });
    throw new Error(
      `Invalid backend environment configuration: ${fieldIssues
        .map((i) => `${i.variable} (${i.reason})`)
        .join('; ')}`
    );
  }

  const data = parsed.data;

  // Resolve publishable/anon key without leaking key material
  const publishableKey = data.SUPABASE_PUBLISHABLE_KEY || data.SUPABASE_ANON_KEY;
  if (!publishableKey || publishableKey.length < 20) {
    logger.error('Missing Supabase publishable/anon key');
    throw new Error(
      'Invalid backend environment configuration: Set SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY).'
    );
  }

  // Resolve secret/service_role key without leaking key material
  const secretKey = data.SUPABASE_SECRET_KEY || data.SUPABASE_SERVICE_ROLE_KEY;
  if (!secretKey || secretKey.length < 20) {
    logger.error('Missing Supabase server secret/service_role key');
    throw new Error(
      'Invalid backend environment configuration: Set SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).'
    );
  }

  // Prevent accidentally using the same key for both publishable and secret roles
  if (publishableKey === secretKey) {
    logger.error('Supabase publishable key and secret key must not be identical');
    throw new Error(
      'Invalid backend environment configuration: SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY must be distinct keys.'
    );
  }

  // Validate SUPER_ADMIN_CLAIM_SECRET if provided
  const claimSecret = data.SUPER_ADMIN_CLAIM_SECRET;
  if (claimSecret.length > 0) {
    if (claimSecret.length < 32) {
      throw new Error(
        'Invalid backend environment configuration: SUPER_ADMIN_CLAIM_SECRET must be at least 32 characters.'
      );
    }
    if (KNOWN_UNSAFE_PLACEHOLDERS.has(claimSecret.toLowerCase())) {
      throw new Error(
        'Invalid backend environment configuration: SUPER_ADMIN_CLAIM_SECRET cannot use a placeholder string.'
      );
    }
  }

  const normalizedFrontendUrl = data.FRONTEND_URL.replace(/\/+$/, '');
  const extraOrigins = data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const corsOrigins = Array.from(new Set([normalizedFrontendUrl, ...extraOrigins]));

  return Object.freeze({
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    apiPrefix: data.API_PREFIX.replace(/\/+$/, '') || '/api/v1',
    logLevel: data.LOG_LEVEL,
    frontendUrl: normalizedFrontendUrl,
    corsOrigins,
    supabaseUrl: data.SUPABASE_URL.replace(/\/+$/, ''),
    supabasePublishableKey: publishableKey,
    supabaseSecretKey: secretKey,
    superAdminClaimSecret: claimSecret,
    isSuperAdminClaimEnabled: claimSecret.length >= 32,
  });
}

export const env: AppEnv = validateEnv();
