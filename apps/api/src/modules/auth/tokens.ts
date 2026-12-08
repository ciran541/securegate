/**
 * Access tokens (JWT, HS256, 15 minutes) and refresh tokens (opaque random strings).
 *
 * Access token = a signed note: "user X with role Y, session Z, valid until T". The API can
 * check it without a database lookup, which is why it must be short-lived.
 * Refresh token = a long random password for one session, stored only as a hash.
 */
import { randomUUID } from 'node:crypto';
import { SignJWT, errors as joseErrors, jwtVerify } from 'jose';
import { ErrorCode, RoleSchema, type Role } from '@securegate/shared';
import { env } from '../../config/env.js';
import { randomToken, sha256Hex } from '../../lib/crypto.js';
import { AppError, unauthenticated } from '../../lib/errors.js';

const ALGORITHM = 'HS256';
const accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

export interface AccessTokenClaims {
  userId: string;
  role: Role;
  /** Session (refresh-token family) id, so logout can revoke exactly this session. */
  sessionId: string;
}

export async function signAccessToken(
  claims: AccessTokenClaims,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + env.JWT_ACCESS_TTL;
  const token = await new SignJWT({ role: claims.role, sid: claims.sessionId })
    .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
    .setSubject(claims.userId)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAtSeconds)
    .setJti(randomUUID())
    .sign(accessKey);
  return { token, expiresAt: new Date(expiresAtSeconds * 1000) };
}

/**
 * Verifies signature, algorithm, issuer, audience and expiry.
 * Expired → 401 TOKEN_EXPIRED (the client should refresh). Anything else → 401 UNAUTHENTICATED.
 */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, accessKey, {
      algorithms: [ALGORITHM], // never accept "none" or an algorithm the attacker picks
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });
    const role = RoleSchema.safeParse(payload.role);
    if (!payload.sub || !role.success || typeof payload.sid !== 'string') {
      throw unauthenticated('Invalid access token.');
    }
    return { userId: payload.sub, role: role.data, sessionId: payload.sid };
  } catch (err) {
    if (err instanceof joseErrors.JWTExpired) {
      throw new AppError(401, ErrorCode.TOKEN_EXPIRED, 'Access token expired. Refresh it and retry.');
    }
    if (err instanceof AppError) throw err;
    throw unauthenticated('Invalid access token.');
  }
}

/** A new refresh token: the raw value goes to the client, only the hash is stored. */
export function newRefreshToken(): { raw: string; hash: string } {
  const raw = randomToken(32);
  return { raw, hash: sha256Hex(raw) };
}

export const hashRefreshToken = sha256Hex;
