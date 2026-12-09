import crypto from 'crypto';

/**
 * Constant-time string comparison using SHA-256 digests so input length
 * differences never leak timing information.
 */
export function timingSafeSecretEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }

  const providedHash = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();

  return crypto.timingSafeEqual(providedHash, expectedHash);
}
