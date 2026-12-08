/**
 * Small crypto helpers built on Node's standard library.
 */
import { createHash, randomBytes } from 'node:crypto';

/** A URL-safe random string. 32 bytes = 256 bits: impossible to guess. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/**
 * SHA-256 as hex. Used to store refresh tokens: the database keeps only the hash, so a
 * leaked database does not contain usable tokens. (A fast hash is fine here because the
 * input is already 256 bits of randomness; passwords need a slow hash like Argon2.)
 */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
