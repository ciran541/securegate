/**
 * Visitors: the people who visit (reused across visits).
 * ADMIN: everyone. GUARD: only people who have (had) a visit at one of their properties.
 * RESIDENT: no direct access (they create visitors inline when pre-registering a visit).
 */
import type {
  CreateVisitorRequest,
  ListVisitorsQuery,
  ListVisitsQuery,
  PageMeta,
  UpdateVisitorRequest,
  Visit,
  Visitor,
} from '@securegate/shared';
import { writeAudit } from '../../lib/audit.js';
import type { Actor, RequestContext } from '../../lib/context.js';
import { notFound } from '../../lib/errors.js';
import { pageArgs, pageMeta } from '../../lib/pagination.js';
import { prisma, type Prisma } from '../../lib/prisma.js';
import { isAdmin } from '../../lib/scope.js';
import * as visits from '../visits/visits.service.js';

export function toVisitorDto(v: Prisma.VisitorGetPayload<object>): Visitor {
  return {
    id: v.id,
    fullName: v.fullName,
    phone: v.phone,
    email: v.email,
    company: v.company,
    idLast4: v.idLast4,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

/** Guards see a visitor only if that person has a visit at one of the guard's properties. */
function visitorScope(actor: Actor): Prisma.VisitorWhereInput {
  return isAdmin(actor) ? {} : { visits: { some: { propertyId: { in: actor.propertyIds } } } };
}

async function findInScope(actor: Actor, id: string) {
  const visitor = await prisma.visitor.findFirst({ where: { id, ...visitorScope(actor) } });
  if (!visitor) throw notFound('Visitor');
  return visitor;
}

export async function list(ctx: RequestContext, query: ListVisitorsQuery): Promise<{ data: Visitor[]; meta: PageMeta }> {
  const where: Prisma.VisitorWhereInput = {
    AND: [
      visitorScope(ctx.actor),
      query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
              { visits: { some: { vehiclePlate: { contains: query.search.toUpperCase() } } } },
            ],
          }
        : {},
    ],
  };
  const [rows, total] = await prisma.$transaction([
    prisma.visitor.findMany({
      where,
      orderBy: [{ [query.sort.field]: query.sort.direction }, { id: 'asc' }],
      ...pageArgs(query),
    }),
    prisma.visitor.count({ where }),
  ]);
  return { data: rows.map(toVisitorDto), meta: pageMeta(query, total) };
}

export async function getById(ctx: RequestContext, id: string): Promise<Visitor> {
  return toVisitorDto(await findInScope(ctx.actor, id));
}

export async function create(ctx: RequestContext, input: CreateVisitorRequest): Promise<Visitor> {
  const visitor = await prisma.$transaction(async (tx) => {
    const created = await tx.visitor.create({ data: { ...input, createdById: ctx.actor.id } });
    await writeAudit(tx, {
      actorId: ctx.actor.id,
      action: 'visitor.create',
      entityType: 'visitor',
      entityId: created.id,
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
    return created;
  });
  return toVisitorDto(visitor);
}

export async function update(ctx: RequestContext, id: string, input: UpdateVisitorRequest): Promise<Visitor> {
  await findInScope(ctx.actor, id);
  const visitor = await prisma.$transaction(async (tx) => {
    const updated = await tx.visitor.update({ where: { id }, data: input });
    await writeAudit(tx, {
      actorId: ctx.actor.id,
      action: 'visitor.update',
      entityType: 'visitor',
      entityId: id,
      metadata: { changedFields: Object.keys(input) },
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
    return updated;
  });
  return toVisitorDto(visitor);
}

/** A visitor's visit history, limited to what the caller may see. */
export async function listVisits(
  ctx: RequestContext,
  id: string,
  query: ListVisitsQuery,
): Promise<{ data: Visit[]; meta: PageMeta }> {
  await findInScope(ctx.actor, id);
  return visits.list(ctx, query, { visitorId: id });
}
