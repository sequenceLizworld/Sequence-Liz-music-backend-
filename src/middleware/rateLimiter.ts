import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const isTestEnv = env.nodeEnv === 'test';

function buildRateLimitResponse(code: string, message: string) {
  return {
    success: false,
    error: {
      code,
      message,
    },
  };
}

export const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 10000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: buildRateLimitResponse(
    'RATE_LIMIT_EXCEEDED',
    'Too many requests from this IP. Please try again later.'
  ),
});

export const authMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 10000 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: buildRateLimitResponse(
    'AUTH_RATE_LIMIT_EXCEEDED',
    'Too many authentication attempts. Please wait 15 minutes and try again.'
  ),
});

export const superAdminClaimLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTestEnv ? 10000 : 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: buildRateLimitResponse(
    'CLAIM_RATE_LIMIT_EXCEEDED',
    'Too many Super Admin claim attempts. Access temporarily throttled.'
  ),
});
