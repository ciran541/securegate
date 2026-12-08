/**
 * The single Prisma client for the whole process.
 *
 * Prisma 7 talks to PostgreSQL through a "driver adapter": here the standard `pg` driver.
 * Pool settings come from pg, so we set the important ones explicitly.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import type { ITXClientDenyList } from '@prisma/client/runtime/client';
import { env } from '../config/env.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

export function createPrismaClient(connectionString: string) {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      max: 10, // connections in the pool: plenty for one API instance on a small VPS
      connectionTimeoutMillis: 5_000, // fail fast if the database is unreachable
      idleTimeoutMillis: 30_000,
    }),
    // Global safety net: password hashes are never loaded unless a query explicitly asks for
    // them with `omit: { passwordHash: false }` (only the auth service does).
    omit: { user: { passwordHash: true } },
  });
}

export const prisma = createPrismaClient(env.DATABASE_URL);

/** Either the client or a transaction client (`tx`): lets helpers run inside or outside a transaction. */
export type Db = Omit<typeof prisma, ITXClientDenyList>;

/** True when Prisma reports a unique-constraint violation (error code P2002). */
export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export { Prisma };
