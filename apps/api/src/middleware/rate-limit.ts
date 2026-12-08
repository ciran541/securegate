/**
 * Rate limits (express-rate-limit, in-memory store).
 *
 * In-memory means: counters reset when the API restarts and are not shared between
 * instances. That is fine for SecureGate's single API instance (see docs/01-architecture.md §14).
 * Clients receive standard `RateLimit-*` headers, and `Retry-After` once they are blocked.
 */
import type { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { ErrorCode } from '@securegate/shared';
import { sendError } from './error-handler.js';

const ONE_MINUTE = 60_000;

function limiter(limit: number, keyGenerator?: (req: Request) => string) {
  return rateLimit({
    windowMs: ONE_MINUTE,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (req, res) =>
      sendError(req, res, 429, ErrorCode.RATE_LIMITED, 'Too many requests. Please wait and try again.'),
  });
}

/** Everything under /api: per client IP. */
export const globalRateLimit = (perMinute: number) => limiter(perMinute);

/**
 * Login: per IP **and** email, so one attacker cannot try many passwords against one account,
 * and one busy office IP does not lock out everyone else.
 * ipKeyGenerator() groups IPv6 addresses by subnet (one user often controls a whole /64).
 */
export const loginRateLimit = (perMinute: number) =>
  limiter(perMinute, (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${ipKeyGenerator(req.ip ?? 'unknown')}|${email}`;
  });

/** Refresh: per IP. */
export const refreshRateLimit = (perMinute: number) => limiter(perMinute);
