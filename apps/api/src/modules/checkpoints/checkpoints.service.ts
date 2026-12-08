/**
 * Checkpoints (gates, barriers, lobby desks).
 * ADMIN: everything. GUARD: read checkpoints at assigned properties. RESIDENT: no access (route).
 * Gate state fields are read-only here; only the gate simulator changes them (Phase 5).
 */
import type {
  Checkpoint,
  CreateCheckpointRequest,
  ListCheckpointsQuery,
  PageMeta,
  UpdateCheckpointRequest,
} from '@securegate/shared';
import { writeAudit } from '../../lib/audit.js';
import type { RequestContext } from '../../lib/context.js';
import { conflict, notFound } from '../../lib/errors.js';
import { pageArgs, pageMeta } from '../../lib/pagination.js';
import { isUniqueViolation, prisma, type Prisma } from '../../lib/prisma.js';
import { assertPropertyInScope, canAccessProperty } from '../../lib/scope.js';

export function toCheckpointDto(c: Prisma.CheckpointGetPayload<object>): Checkpoint {
  return {
    id: c.id,
    propertyId: c.propertyId,
    name: c.name,
    type: c.type,
    hasGate: c.hasGate,
    gateState: c.gateState,
    gateStateChangedAt: c.gateStateChangedAt.toISOString(),
    gateVersion: c.gateVersion,
    isActive: c.isActive,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

const nameTaken = (name: string) => conflict(`A checkpoint named "${name}" already exists in this property.`);

export async function listForProperty(
  ctx: RequestContext,
  propertyId: string,
  query: ListCheckpointsQuery,
): Promise<{ data: Checkpoint[]; meta: PageMeta }> {
  assertPropertyInScope(ctx.actor, propertyId);
  const property = await prisma.property.findUnique({ where: { id: propertyId }, select: { id: true } });
  if (!property) throw notFound('Property');

  const where: Prisma.CheckpointWhereInput = { propertyId, isActive: query.isActive };
  const [rows, total] = await prisma.$transaction([
    prisma.checkpoint.findMany({
      where,
      orderBy: [{ [query.sort.field]: query.sort.direction }, { id: 'asc' }],
      ...pageArgs(query),
    }),
    prisma.checkpoint.count({ where }),
  ]);
  return { data: rows.map(toCheckpointDto), meta: pageMeta(query, total) };
}

export async function getById(ctx: RequestContext, id: string): Promise<Checkpoint> {
  const checkpoint = await prisma.checkpoint.findUnique({ where: { id } });
  if (!checkpoint || !canAccessProperty(ctx.actor, checkpoint.propertyId)) throw notFound('Checkpoint');
  return toCheckpointDto(checkpoint);
}

export async function create(
  ctx: RequestContext,
  propertyId: string,
  input: CreateCheckpointRequest,
): Promise<Checkpoint> {
  const property = await prisma.property.findUnique({ where: { id: propertyId }, select: { id: true } });
  if (!property) throw notFound('Property');
  try {
    const checkpoint = await prisma.$transaction(async (tx) => {
      const created = await tx.checkpoint.create({
        data: {
          propertyId,
          name: input.name,
          type: input.type,
          hasGate: input.hasGate ?? input.type !== 'LOBBY_DESK',
        },
      });
      await writeAudit(tx, {
        actorId: ctx.actor.id,
        action: 'checkpoint.create',
        entityType: 'checkpoint',
        entityId: created.id,
        propertyId,
        metadata: { name: created.name, type: created.type, hasGate: created.hasGate },
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return created;
    });
    return toCheckpointDto(checkpoint);
  } catch (err) {
    if (isUniqueViolation(err)) throw nameTaken(input.name);
    throw err;
  }
}

export async function update(ctx: RequestContext, id: string, input: UpdateCheckpointRequest): Promise<Checkpoint> {
  const existing = await prisma.checkpoint.findUnique({ where: { id }, select: { propertyId: true } });
  if (!existing) throw notFound('Checkpoint');
  try {
    const checkpoint = await prisma.$transaction(async (tx) => {
      const updated = await tx.checkpoint.update({ where: { id }, data: input });
      await writeAudit(tx, {
        actorId: ctx.actor.id,
        action: 'checkpoint.update',
        entityType: 'checkpoint',
        entityId: id,
        propertyId: existing.propertyId,
        metadata: { changedFields: Object.keys(input) },
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return updated;
    });
    return toCheckpointDto(checkpoint);
  } catch (err) {
    if (isUniqueViolation(err) && input.name) throw nameTaken(input.name);
    throw err;
  }
}
