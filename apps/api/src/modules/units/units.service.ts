/**
 * Units (flats, office suites) inside a property.
 * ADMIN: everything. GUARD: read units of assigned properties. RESIDENT: only their own unit.
 */
import type { CreateUnitRequest, ListUnitsQuery, PageMeta, Unit, UpdateUnitRequest } from '@securegate/shared';
import { writeAudit } from '../../lib/audit.js';
import type { RequestContext } from '../../lib/context.js';
import { conflict, notFound } from '../../lib/errors.js';
import { pageArgs, pageMeta } from '../../lib/pagination.js';
import { isUniqueViolation, prisma, type Prisma } from '../../lib/prisma.js';
import { assertPropertyInScope } from '../../lib/scope.js';

export function toUnitDto(u: Prisma.UnitGetPayload<object>): Unit {
  return {
    id: u.id,
    propertyId: u.propertyId,
    label: u.label,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

const labelTaken = (label: string) => conflict(`A unit labelled "${label}" already exists in this property.`);

async function assertPropertyExists(propertyId: string): Promise<void> {
  const property = await prisma.property.findUnique({ where: { id: propertyId }, select: { id: true } });
  if (!property) throw notFound('Property');
}

export async function listForProperty(
  ctx: RequestContext,
  propertyId: string,
  query: ListUnitsQuery,
): Promise<{ data: Unit[]; meta: PageMeta }> {
  assertPropertyInScope(ctx.actor, propertyId);
  await assertPropertyExists(propertyId);

  const where: Prisma.UnitWhereInput = {
    propertyId,
    // Data minimisation: a resident does not need a list of their neighbours' units.
    ...(ctx.actor.role === 'RESIDENT' ? { id: { in: ctx.actor.unitId ? [ctx.actor.unitId] : [] } } : {}),
    ...(query.search ? { label: { contains: query.search, mode: 'insensitive' } } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.unit.findMany({
      where,
      orderBy: [{ [query.sort.field]: query.sort.direction }, { id: 'asc' }],
      ...pageArgs(query),
    }),
    prisma.unit.count({ where }),
  ]);
  return { data: rows.map(toUnitDto), meta: pageMeta(query, total) };
}

export async function create(ctx: RequestContext, propertyId: string, input: CreateUnitRequest): Promise<Unit> {
  await assertPropertyExists(propertyId);
  try {
    const unit = await prisma.$transaction(async (tx) => {
      const created = await tx.unit.create({ data: { propertyId, label: input.label } });
      await writeAudit(tx, {
        actorId: ctx.actor.id,
        action: 'unit.create',
        entityType: 'unit',
        entityId: created.id,
        propertyId,
        metadata: { label: created.label },
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return created;
    });
    return toUnitDto(unit);
  } catch (err) {
    if (isUniqueViolation(err)) throw labelTaken(input.label);
    throw err;
  }
}

export async function update(ctx: RequestContext, id: string, input: UpdateUnitRequest): Promise<Unit> {
  const existing = await prisma.unit.findUnique({ where: { id }, select: { propertyId: true } });
  if (!existing) throw notFound('Unit');
  try {
    const unit = await prisma.$transaction(async (tx) => {
      const updated = await tx.unit.update({ where: { id }, data: { label: input.label } });
      await writeAudit(tx, {
        actorId: ctx.actor.id,
        action: 'unit.update',
        entityType: 'unit',
        entityId: id,
        propertyId: existing.propertyId,
        metadata: { label: updated.label },
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return updated;
    });
    return toUnitDto(unit);
  } catch (err) {
    if (isUniqueViolation(err)) throw labelTaken(input.label);
    throw err;
  }
}
