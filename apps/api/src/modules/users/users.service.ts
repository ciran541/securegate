/**
 * User management (ADMIN only; the routes enforce the role).
 */
import argon2 from 'argon2';
import {
  ErrorCode,
  type CreateUserRequest,
  type ListUsersQuery,
  type PageMeta,
  type PropertyAssignmentsRequest,
  type UpdateUserRequest,
  type User,
} from '@securegate/shared';
import { writeAudit } from '../../lib/audit.js';
import type { RequestContext } from '../../lib/context.js';
import { businessRule, conflict, notFound } from '../../lib/errors.js';
import { pageArgs, pageMeta } from '../../lib/pagination.js';
import { isUniqueViolation, prisma, type Db, type Prisma } from '../../lib/prisma.js';

const userInclude = { guardAssignments: { select: { propertyId: true } } } as const;
type UserRow = Omit<Prisma.UserGetPayload<{ include: typeof userInclude }>, 'passwordHash'>;

/** The API representation: no password hash, ISO dates, guard property ids flattened. */
export function toUserDto(u: UserRow): User {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    unitId: u.unitId,
    propertyIds: u.guardAssignments.map((a) => a.propertyId),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

async function assertUnitExists(db: Db, unitId: string): Promise<void> {
  const unit = await db.unit.findUnique({ where: { id: unitId }, select: { id: true } });
  if (!unit) throw businessRule('The unit does not exist.', ErrorCode.BUSINESS_RULE_VIOLATION, [{ path: 'unitId', message: 'Unknown unit' }]);
}

async function assertPropertiesExist(db: Db, propertyIds: string[]): Promise<void> {
  if (propertyIds.length === 0) return;
  const found = await db.property.findMany({ where: { id: { in: propertyIds } }, select: { id: true } });
  const known = new Set(found.map((p) => p.id));
  const missing = propertyIds.filter((id) => !known.has(id));
  if (missing.length > 0) {
    throw businessRule('One or more properties do not exist.', ErrorCode.BUSINESS_RULE_VIOLATION, missing.map((id) => ({ path: 'propertyIds', message: `Unknown property ${id}` })));
  }
}

export async function list(query: ListUsersQuery): Promise<{ data: User[]; meta: PageMeta }> {
  const where: Prisma.UserWhereInput = {
    role: query.role,
    isActive: query.isActive,
    ...(query.search
      ? {
          OR: [
            { fullName: { contains: query.search, mode: 'insensitive' } },
            { email: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(query.propertyId
      ? {
          AND: [
            {
              OR: [
                { guardAssignments: { some: { propertyId: query.propertyId } } },
                { unit: { propertyId: query.propertyId } },
              ],
            },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      include: userInclude,
      orderBy: [{ [query.sort.field]: query.sort.direction }, { id: 'asc' }],
      ...pageArgs(query),
    }),
    prisma.user.count({ where }),
  ]);
  return { data: rows.map(toUserDto), meta: pageMeta(query, total) };
}

export async function getById(id: string): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id }, include: userInclude });
  if (!user) throw notFound('User');
  return toUserDto(user);
}

export async function create(ctx: RequestContext, input: CreateUserRequest): Promise<User> {
  if (input.unitId) await assertUnitExists(prisma, input.unitId);
  const propertyIds = input.propertyIds ?? [];
  await assertPropertiesExist(prisma, propertyIds);

  const passwordHash = await argon2.hash(input.password);
  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          fullName: input.fullName,
          phone: input.phone ?? null,
          role: input.role,
          unitId: input.unitId ?? null,
          guardAssignments: { create: propertyIds.map((propertyId) => ({ propertyId })) },
        },
        include: userInclude,
      });
      await writeAudit(tx, {
        actorId: ctx.actor.id,
        action: 'user.create',
        entityType: 'user',
        entityId: created.id,
        metadata: { email: created.email, role: created.role, propertyIds },
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return created;
    });
    return toUserDto(user);
  } catch (err) {
    // The unique index on email is the real guard: even two simultaneous requests can't both win.
    if (isUniqueViolation(err)) throw conflict('A user with this email already exists.', ErrorCode.EMAIL_TAKEN);
    throw err;
  }
}

export async function update(ctx: RequestContext, id: string, input: UpdateUserRequest): Promise<User> {
  const current = await prisma.user.findUnique({ where: { id }, include: userInclude });
  if (!current) throw notFound('User');

  const isSelf = id === ctx.actor.id;
  if (isSelf && ((input.role && input.role !== current.role) || input.isActive === false)) {
    // Stops an admin from locking themselves (and possibly everyone) out.
    throw businessRule('You cannot change your own role or deactivate yourself.', ErrorCode.SELF_MODIFICATION_NOT_ALLOWED);
  }

  const nextRole = input.role ?? current.role;
  let nextUnitId = input.unitId !== undefined ? input.unitId : current.unitId;
  if (nextRole === 'RESIDENT') {
    if (!nextUnitId) throw businessRule('A resident must belong to a unit.', ErrorCode.BUSINESS_RULE_VIOLATION, [{ path: 'unitId', message: 'Required for residents' }]);
    if (nextUnitId !== current.unitId) await assertUnitExists(prisma, nextUnitId);
  } else {
    if (input.unitId) throw businessRule('Only residents belong to a unit.', ErrorCode.BUSINESS_RULE_VIOLATION, [{ path: 'unitId', message: 'Only residents belong to a unit' }]);
    nextUnitId = null; // e.g. a resident promoted to guard leaves their unit
  }

  const deactivating = input.isActive === false && current.isActive;
  const leavingGuardRole = current.role === 'GUARD' && nextRole !== 'GUARD';

  const updated = await prisma.$transaction(async (tx) => {
    if (leavingGuardRole) await tx.guardAssignment.deleteMany({ where: { guardId: id } });
    const user = await tx.user.update({
      where: { id },
      data: {
        fullName: input.fullName,
        phone: input.phone,
        role: nextRole,
        unitId: nextUnitId,
        isActive: input.isActive,
      },
      include: userInclude,
    });
    let revokedSessions = 0;
    if (deactivating) {
      // Their next API request already fails (authenticate checks isActive); this also
      // makes their refresh tokens useless so they cannot get new access tokens.
      ({ count: revokedSessions } = await tx.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }));
    }
    await writeAudit(tx, {
      actorId: ctx.actor.id,
      action: deactivating ? 'user.deactivate' : 'user.update',
      entityType: 'user',
      entityId: id,
      metadata: {
        changedFields: Object.keys(input).filter((k) => input[k as keyof UpdateUserRequest] !== undefined),
        role: user.role,
        isActive: user.isActive,
        ...(deactivating ? { revokedSessions } : {}),
      },
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
    return user;
  });
  return toUserDto(updated);
}

/** Replaces the full list of properties a guard is assigned to. */
export async function setPropertyAssignments(
  ctx: RequestContext,
  id: string,
  input: PropertyAssignmentsRequest,
): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!user) throw notFound('User');
  if (user.role !== 'GUARD') throw businessRule('Only guards can be assigned to properties.');
  await assertPropertiesExist(prisma, input.propertyIds);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.guardAssignment.deleteMany({ where: { guardId: id } });
    await tx.guardAssignment.createMany({ data: input.propertyIds.map((propertyId) => ({ guardId: id, propertyId })) });
    await writeAudit(tx, {
      actorId: ctx.actor.id,
      action: 'user.property_assignments',
      entityType: 'user',
      entityId: id,
      metadata: { propertyIds: input.propertyIds },
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
    return tx.user.findUniqueOrThrow({ where: { id }, include: userInclude });
  });
  return toUserDto(updated);
}
