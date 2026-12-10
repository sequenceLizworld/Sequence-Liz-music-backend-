// Ensures deterministic test environment variables exist before env.ts loads during Vitest runs.
// Uses strictly synthetic non-prefixed fixture strings so GitHub secret scanning is never triggered.
process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.API_PREFIX = '/api/v1';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example-project.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  'unit_test_dummy_public_fixture_value_not_a_real_credential';
process.env.SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY ||
  'unit_test_dummy_admin_fixture_value_not_a_real_credential';
process.env.SUPER_ADMIN_CLAIM_SECRET =
  process.env.SUPER_ADMIN_CLAIM_SECRET ||
  'unit_test_dummy_claim_fixture_value_over_32_characters_long';
process.env.CORS_ORIGINS = 'http://localhost:5173';
