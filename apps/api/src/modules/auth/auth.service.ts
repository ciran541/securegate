/**
 * Authentication business rules: login, refresh-token rotation with reuse detection,
 * logout, current user, change password. No Express in here (see auth.controller.ts).
 */
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import {
  ErrorCode,
  type AuthUser,
  type ChangePasswordRequest,
  type ClientType,
  type LoginRequest,
} from '@securegate/shared';
import { env } from '../../config/env.js';
import { writeAudit } from '../../lib/audit.js';
import type { Actor, ClientInfo, RequestContext } from '../../lib/context.js';
import { AppError, businessRule, unauthenticated } from '../../lib/errors.js';
import { prisma, type Db, type Prisma } from '../../lib/prisma.js';
import { hashRefreshToken, newRefreshToken, signAccessToken } from './tokens.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Relations needed to build an AuthUser. */
const authUserInclude = {
  unit: { select: { id: true, label: true, propertyId: true, property: { select: { id: true, name: true, code: true } } } },
  guardAssignments: {
    select: { property: { select: { id: true, name: true, code: true } } },
    orderBy: { property: { name: 'asc' } },
  },
} as const;

type UserWithAuthRelations = Omit<Prisma.UserGetPayload<{ include: typeof authUserInclude }>, 'passwordHash'>;

export function toAuthUser(user: UserWithAuthRelations): AuthUser {
  const properties =
    user.role === 'GUARD'
      ? user.guardAssignments.map((a) => a.property)
      : user.role === 'RESIDENT' && user.unit
        ? [user.unit.property]
        : [];
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    unit: user.unit ? { id: user.unit.id, label: user.unit.label, propertyId: user.unit.propertyId } : null,
    properties,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
  };
}

export interface IssuedSession {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  client: ClientType;
  user: AuthUser;
}

/**
 * Argon2 hash of a random throw-away password. When the email does not exist we still run
 * one argon2.verify() against it, so "unknown email" takes as long as "wrong password" and
 * response timing does not reveal which emails have accounts.
 */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= argon2.hash(randomUUID()));

async function passwordMatches(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

const invalidCredentials = () =>
  new AppError(401, ErrorCode.INVALID_CREDENTIALS, 'Email or password is incorrect.');

async function createRefreshToken(
  db: Db,
  args: { userId: string; familyId: string; client: ClientType; userAgent: string | undefined },
) {
  const { raw, hash } = newRefreshToken();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
  const row = await db.refreshToken.create({
    data: {
      userId: args.userId,
      tokenHash: hash,
      familyId: args.familyId,
      expiresAt,
      client: args.client,
      userAgent: args.userAgent?.slice(0, 200) ?? null,
    },
  });
  return { raw, row };
}

async function revokeFamily(familyId: string): Promise<number> {
  const { count } = await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count;
}

// ---- Login ----------------------------------------------------------------------

export async function login(input: LoginRequest, client: ClientInfo): Promise<IssuedSession> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: authUserInclude,
    omit: { passwordHash: false }, // the one place that needs the hash
  });

  const ok = await passwordMatches(user?.passwordHash ?? (await getDummyHash()), input.password);

  if (!user || !ok || !user.isActive) {
    await writeAudit(prisma, {
      actorId: user?.id ?? null,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: user?.id ?? null,
      metadata: {
        email: input.email,
        reason: !user ? 'UNKNOWN_EMAIL' : !ok ? 'WRONG_PASSWORD' : 'ACCOUNT_INACTIVE',
      },
      ip: client.ip,
      requestId: client.requestId,
    });
    // Same answer in all three cases: don't tell an attacker which part was wrong.
    throw invalidCredentials();
  }

  const familyId = randomUUID();
  const { refresh, updatedUser } = await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      include: authUserInclude,
    });
    const refresh = await createRefreshToken(tx, {
      userId: user.id,
      familyId,
      client: input.client,
      userAgent: client.userAgent,
    });
    await writeAudit(tx, {
      actorId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      metadata: { client: input.client },
      ip: client.ip,
      requestId: client.requestId,
    });
    return { refresh, updatedUser };
  });

  const access = await signAccessToken({ userId: user.id, role: user.role, sessionId: familyId });
  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken: refresh.raw,
    refreshTokenExpiresAt: refresh.row.expiresAt,
    client: input.client,
    user: toAuthUser(updatedUser),
  };
}

// ---- Refresh (rotation + reuse detection) ---------------------------------------

export async function refresh(rawToken: string, client: ClientInfo): Promise<IssuedSession> {
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
    include: { user: { include: authUserInclude } },
  });
  if (!existing) throw unauthenticated('Session not found. Please log in again.');

  const reuseDetected = async () => {
    const revoked = await revokeFamily(existing.familyId);
    await writeAudit(prisma, {
      actorId: existing.userId,
      action: 'auth.refresh_token_reused',
      entityType: 'session',
      entityId: existing.familyId,
      metadata: { revokedTokens: revoked },
      ip: client.ip,
      requestId: client.requestId,
    });
    return new AppError(
      401,
      ErrorCode.REFRESH_TOKEN_REUSED,
      'This session was ended because an old refresh token was reused. Please log in again.',
    );
  };

  if (existing.revokedAt) {
    // Rotated already (it has a successor) → someone is replaying an old token: assume theft.
    if (existing.replacedById) throw await reuseDetected();
    // Revoked by logout / deactivation → simply not valid any more.
    throw unauthenticated('Session ended. Please log in again.');
  }
  if (existing.expiresAt <= new Date()) throw unauthenticated('Session expired. Please log in again.');
  if (!existing.user.isActive) {
    await revokeFamily(existing.familyId);
    throw unauthenticated('This account is not active.');
  }

  const clientType: ClientType = existing.client === 'mobile' ? 'mobile' : 'web';

  const next = await prisma.$transaction(async (tx) => {
    // Conditional update = the race guard. If two requests rotate the same token at the
    // same moment, only one sees count === 1; the other is treated as reuse.
    const claimed = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) return null;
    const created = await createRefreshToken(tx, {
      userId: existing.userId,
      familyId: existing.familyId,
      client: clientType,
      userAgent: client.userAgent,
    });
    await tx.refreshToken.update({ where: { id: existing.id }, data: { replacedById: created.row.id } });
    return created;
  });
  if (!next) throw await reuseDetected();

  const access = await signAccessToken({
    userId: existing.userId,
    role: existing.user.role,
    sessionId: existing.familyId,
  });
  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken: next.raw,
    refreshTokenExpiresAt: next.row.expiresAt,
    client: clientType,
    user: toAuthUser(existing.user),
  };
}

// ---- Logout -----------------------------------------------------------------------

/** Ends the current session (its whole refresh-token family). */
export async function logout(ctx: RequestContext): Promise<void> {
  const count = await revokeFamily(ctx.actor.sessionId);
  await writeAudit(prisma, {
    actorId: ctx.actor.id,
    action: 'auth.logout',
    entityType: 'session',
    entityId: ctx.actor.sessionId,
    metadata: { revokedTokens: count },
    ip: ctx.ip,
    requestId: ctx.requestId,
  });
}

/** Ends every session of the user, on every device. */
export async function logoutAll(ctx: RequestContext): Promise<void> {
  const { count } = await prisma.refreshToken.updateMany({
    where: { userId: ctx.actor.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await writeAudit(prisma, {
    actorId: ctx.actor.id,
    action: 'auth.logout_all',
    entityType: 'user',
    entityId: ctx.actor.id,
    metadata: { revokedTokens: count },
    ip: ctx.ip,
    requestId: ctx.requestId,
  });
}

// ---- Me & change password -----------------------------------------------------------

export async function me(actor: Actor): Promise<AuthUser> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: actor.id }, include: authUserInclude });
  return toAuthUser(user);
}

/** Requires the current password. Keeps this session, ends all others. */
export async function changePassword(ctx: RequestContext, input: ChangePasswordRequest): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: ctx.actor.id },
    select: { passwordHash: true },
  });
  if (!(await passwordMatches(user.passwordHash, input.currentPassword))) {
    // 422, not 401: the caller IS authenticated; a 401 would make clients try to refresh.
    throw businessRule('The current password is incorrect.', ErrorCode.WRONG_PASSWORD);
  }
  const newHash = await argon2.hash(input.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: ctx.actor.id }, data: { passwordHash: newHash } });
    const { count } = await tx.refreshToken.updateMany({
      where: { userId: ctx.actor.id, revokedAt: null, familyId: { not: ctx.actor.sessionId } },
      data: { revokedAt: new Date() },
    });
    await writeAudit(tx, {
      actorId: ctx.actor.id,
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: ctx.actor.id,
      metadata: { otherSessionsRevoked: count },
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
  });
}
