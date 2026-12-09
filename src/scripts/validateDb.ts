import { env } from '../config/env';
import { checkSupabaseConnection } from '../db/supabase';
import { logger } from '../utils/logger';

export async function runDatabaseValidation(): Promise<number> {
  logger.info('Starting non-destructive Supabase connection & Phase 1 schema validation', {
    projectUrl: env.supabaseUrl,
    nodeEnv: env.nodeEnv,
  });

  const result = await checkSupabaseConnection();

  if (!result.ok) {
    logger.error('Supabase validation failed', {
      projectUrl: result.projectUrl,
      authClientReachable: result.authClientReachable,
      adminClientReachable: result.adminClientReachable,
      tablesVerified: result.tablesVerified,
      errors: result.errors,
    });
    return 1;
  }

  logger.info('Supabase connection and Phase 1 schema verified successfully', {
    projectUrl: result.projectUrl,
    authClientReachable: result.authClientReachable,
    adminClientReachable: result.adminClientReachable,
    tablesVerified: result.tablesVerified,
  });
  return 0;
}

if (require.main === module) {
  runDatabaseValidation()
    .then((exitCode) => {
      process.exit(exitCode);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Unexpected validation error';
      logger.error('Fatal database validation failure', { reason: message });
      process.exit(1);
    });
}
