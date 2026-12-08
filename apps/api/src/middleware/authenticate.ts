/**
 * Who is calling? Runs before every protected route.
 *
 * 1. Read `Authorization: Bearer <access token>`.
 * 2. Verify the JWT (signature, issuer, audience, expiry).
 * 3. Load the user from the database on EVERY request (one indexed query), so a deactivated
 *    user or a changed role takes effect immediately instead of after up to 15 minutes.
 * 4. Attach `req.actor` for authorize() and the services.
 */
import type { RequestHandler } from 'express';
import { unauthenticated } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';

export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.get('authorization');
  const match = header ? /^Bearer ([A-Za-z0-9._-]+)$/.exec(header) : null;
  if (!match?.[1]) throw unauthenticated();

  const claims = await verifyAccessToken(match[1]);

  const user = await prisma.user.findUnique({
    where: { id: claims.userId },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      unitId: true,
      unit: { select: { propertyId: true } },
      guardAssignments: { select: { propertyId: true } },
    },
  });
  if (!user || !user.isActive) throw unauthenticated('This account is not active.');

  const propertyIds =
    user.role === 'GUARD'
      ? user.guardAssignments.map((a) => a.propertyId)
      : user.role === 'RESIDENT' && user.unit
        ? [user.unit.propertyId]
        : [];

  req.actor = {
    id: user.id,
    email: user.email,
    role: user.role, // from the database, not the token: role changes apply immediately
    unitId: user.unitId,
    propertyIds,
    sessionId: claims.sessionId,
  };
  next();
};
