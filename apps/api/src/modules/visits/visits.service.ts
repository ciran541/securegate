/**
 * Visits: one occasion of a visitor coming to a property.
 *
 * Scope:  ADMIN all · GUARD visits at assigned properties · RESIDENT visits they host.
 * Status changes in this phase: EXPECTED → CANCELLED (cancel), and edits while EXPECTED.
 * Check-in / check-out / deny arrive in Phase 5 and will follow the same pattern:
 * a conditional update `WHERE status = <expected>` so two clicks can never both win.
 */
import {
  ErrorCode,
  type CancelVisitRequest,
  type CreateVisitRequest,
  type ListActiveVisitsQuery,
  type ListVisitsQuery,
  type PageMeta,
  type UpdateVisitRequest,
  type Visit,
} from '@securegate/shared';
import { writeAudit } from '../../lib/audit.js';
import type { Actor, RequestContext } from '../../lib/context.js';
import { AppError, businessRule, notFound } from '../../lib/errors.js';
import { pageArgs, pageMeta } from '../../lib/pagination.js';
import { prisma, type Prisma } from '../../lib/prisma.js';
import { canAccessProperty, isAdmin } from '../../lib/scope.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** A pre-registration may be up to 1 hour late (guest already at the door) and at most 90 days ahead. */
const MAX_PAST_MS = HOUR_MS;
const MAX_FUTURE_MS = 90 * DAY_MS;

const visitInclude = {
  visitor: { select: { id: true, fullName: true, phone: true, company: true } },
  property: { select: { id: true, name: true, code: true } },
  unit: { select: { id: true, label: true } },
  host: { select: { id: true, fullName: true } },
} as const;
type VisitRow = Prisma.VisitGetPayload<{ include: typeof visitInclude }>;

export function toVisitDto(v: VisitRow): Visit {
  return {
    id: v.id,
    status: v.status,
    source: v.source,
    purpose: v.purpose,
    vehiclePlate: v.vehiclePlate,
    expectedArrivalAt: v.expectedArrivalAt.toISOString(),
    expectedDepartureAt: v.expectedDepartureAt?.toISOString() ?? null,
    checkedInAt: v.checkedInAt?.toISOString() ?? null,
    checkedOutAt: v.checkedOutAt?.toISOString() ?? null,
    notes: v.notes,
    visitor: v.visitor,
    property: v.property,
    unit: v.unit,
    host: v.host,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

/** The visits an actor may see, as a Prisma filter. */
export function visitScope(actor: Actor): Prisma.VisitWhereInput {
  if (isAdmin(actor)) return {};
  if (actor.role === 'RESIDENT') return { hostUserId: actor.id };
  return { propertyId: { in: actor.propertyIds } };
}

async function findInScope(actor: Actor, id: string): Promise<VisitRow> {
  const visit = await prisma.visit.findFirst({ where: { id, ...visitScope(actor) }, include: visitInclude });
  if (!visit) throw notFound('Visit');
  return visit;
}

const notExpected = (status: string) =>
  new AppError(
    409,
    ErrorCode.INVALID_STATUS_TRANSITION,
    `This visit is ${status.toLowerCase().replace('_', ' ')}; only expected visits can be changed or cancelled.`,
  );

function assertArrivalWindow(arrivalIso: string): void {
  const arrival = Date.parse(arrivalIso);
  const now = Date.now();
  if (arrival < now - MAX_PAST_MS || arrival > now + MAX_FUTURE_MS) {
    throw businessRule('Expected arrival must be between 1 hour ago and 90 days from now.', ErrorCode.BUSINESS_RULE_VIOLATION, [
      { path: 'expectedArrivalAt', message: 'Outside the allowed window' },
    ]);
  }
}

// ---- Reads ---------------------------------------------------------------------------

export async function list(
  ctx: RequestContext,
  query: ListVisitsQuery,
  extra: Prisma.VisitWhereInput = {},
): Promise<{ data: Visit[]; meta: PageMeta }> {
  const search = query.search;
  const where: Prisma.VisitWhereInput = {
    AND: [
      visitScope(ctx.actor),
      extra,
      {
        status: query.status,
        propertyId: query.propertyId,
        hostUserId: query.hostUserId,
        expectedArrivalAt: {
          ...(query.from ? { gte: new Date(query.from) } : {}),
          ...(query.to ? { lt: new Date(query.to) } : {}),
        },
      },
      search
        ? {
            OR: [
              { visitor: { fullName: { contains: search, mode: 'insensitive' } } },
              { visitor: { phone: { contains: search } } },
              { vehiclePlate: { contains: search.toUpperCase() } },
            ],
          }
        : {},
    ],
  };
  const [rows, total] = await prisma.$transaction([
    prisma.visit.findMany({
      where,
      include: visitInclude,
      orderBy: [
        // checkedInAt can be NULL (not checked in yet): keep those rows at the end either way.
        query.sort.field === 'checkedInAt'
          ? { checkedInAt: { sort: query.sort.direction, nulls: 'last' } }
          : { [query.sort.field]: query.sort.direction },
        { id: 'asc' },
      ],
      ...pageArgs(query),
    }),
    prisma.visit.count({ where }),
  ]);
  return { data: rows.map(toVisitDto), meta: pageMeta(query, total) };
}

/** "Who is inside right now?" — CHECKED_IN visits, newest first. */
export async function listActive(
  ctx: RequestContext,
  query: ListActiveVisitsQuery,
): Promise<{ data: Visit[]; meta: PageMeta }> {
  return list(ctx, { ...query, status: 'CHECKED_IN', sort: { field: 'checkedInAt', direction: 'desc' } });
}

export async function getById(ctx: RequestContext, id: string): Promise<Visit> {
  return toVisitDto(await findInScope(ctx.actor, id));
}

// ---- Create ----------------------------------------------------------------------------

export async function create(ctx: RequestContext, input: CreateVisitRequest): Promise<Visit> {
  const { actor } = ctx;
  assertArrivalWindow(input.expectedArrivalAt);

  let unitId: string;
  let hostUserId: string | null;
  if (actor.role === 'RESIDENT') {
    // Residents always invite to their OWN unit, as themselves. Anything else in the body is refused,
    // not silently ignored, so a client bug is noticed.
    if (input.visitorId) {
      throw businessRule('Residents register guests with their details, not an existing visitor id.', ErrorCode.BUSINESS_RULE_VIOLATION, [
        { path: 'visitorId', message: 'Not allowed for residents' },
      ]);
    }
    if ((input.unitId && input.unitId !== actor.unitId) || (input.hostUserId && input.hostUserId !== actor.id)) {
      throw businessRule('Residents can only invite guests to their own unit.', ErrorCode.BUSINESS_RULE_VIOLATION);
    }
    if (!actor.unitId) throw businessRule('Your account is not linked to a unit.');
    unitId = actor.unitId;
    hostUserId = actor.id;
  } else {
    if (!input.unitId) {
      throw businessRule('Choose the unit being visited.', ErrorCode.BUSINESS_RULE_VIOLATION, [{ path: 'unitId', message: 'Required' }]);
    }
    unitId = input.unitId;
    hostUserId = input.hostUserId ?? null;
  }

  const unit = await prisma.unit.findUnique({ where: { id: unitId }, select: { id: true, propertyId: true } });
  // A guard asking for a unit at another property gets the same answer as for a missing unit.
  if (!unit || !canAccessProperty(actor, unit.propertyId)) throw notFound('Unit');

  if (hostUserId && actor.role !== 'RESIDENT') {
    const host = await prisma.user.findFirst({
      where: { id: hostUserId, role: 'RESIDENT', unitId, isActive: true },
      select: { id: true },
    });
    if (!host) {
      throw businessRule('The host must be an active resident of that unit.', ErrorCode.BUSINESS_RULE_VIOLATION, [
        { path: 'hostUserId', message: 'Not a resident of this unit' },
      ]);
    }
  }

  if (input.visitorId) {
    const exists = await prisma.visitor.findUnique({ where: { id: input.visitorId }, select: { id: true } });
    if (!exists) throw notFound('Visitor');
  }

  const visit = await prisma.$transaction(async (tx) => {
    const visitorId =
      input.visitorId ?? (await tx.visitor.create({ data: { ...input.visitor!, createdById: actor.id } })).id;
    const created = await tx.visit.create({
      data: {
        visitorId,
        propertyId: unit.propertyId,
        unitId,
        hostUserId,
        source: 'PRE_REGISTERED',
        purpose: input.purpose,
        vehiclePlate: input.vehiclePlate ?? null,
        expectedArrivalAt: new Date(input.expectedArrivalAt),
        expectedDepartureAt: input.expectedDepartureAt ? new Date(input.expectedDepartureAt) : null,
        notes: input.notes ?? null,
        createdById: actor.id,
      },
      include: visitInclude,
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: 'visit.create',
      entityType: 'visit',
      entityId: created.id,
      propertyId: unit.propertyId,
      metadata: { visitorId, newVisitor: !input.visitorId, unitId },
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
    return created;
  });
  return toVisitDto(visit);
}

// ---- Update & cancel (conditional on status = EXPECTED) ----------------------------------

export async function update(ctx: RequestContext, id: string, input: UpdateVisitRequest): Promise<Visit> {
  const current = await findInScope(ctx.actor, id);
  if (input.expectedArrivalAt) assertArrivalWindow(input.expectedArrivalAt);

  const arrival = input.expectedArrivalAt ? new Date(input.expectedArrivalAt) : current.expectedArrivalAt;
  const departure =
    input.expectedDepartureAt === undefined
      ? current.expectedDepartureAt
      : input.expectedDepartureAt === null
        ? null
        : new Date(input.expectedDepartureAt);
  if (departure && departure <= arrival) {
    throw businessRule('Departure must be after arrival.', ErrorCode.BUSINESS_RULE_VIOLATION, [
      { path: 'expectedDepartureAt', message: 'Must be after arrival' },
    ]);
  }

  return prisma.$transaction(async (tx) => {
    // The WHERE on status is the guard: if a guard checked the visitor in a moment ago,
    // this matches 0 rows and nothing changes.
    const { count } = await tx.visit.updateMany({
      where: { id, status: 'EXPECTED' },
      data: {
        purpose: input.purpose,
        vehiclePlate: input.vehiclePlate,
        expectedArrivalAt: input.expectedArrivalAt ? arrival : undefined,
        expectedDepartureAt: input.expectedDepartureAt === undefined ? undefined : departure,
        notes: input.notes,
      },
    });
    if (count === 0) throw notExpected(current.status);
    await writeAudit(tx, {
      actorId: ctx.actor.id,
      action: 'visit.update',
      entityType: 'visit',
      entityId: id,
      propertyId: current.propertyId,
      metadata: { changedFields: Object.keys(input) },
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
    return toVisitDto(await tx.visit.findUniqueOrThrow({ where: { id }, include: visitInclude }));
  });
}

export async function cancel(ctx: RequestContext, id: string, input: CancelVisitRequest): Promise<Visit> {
  const current = await findInScope(ctx.actor, id);
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.visit.updateMany({
      where: { id, status: 'EXPECTED' },
      data: { status: 'CANCELLED' },
    });
    if (count === 0) throw notExpected(current.status);
    // A cancelled visit must not leave a usable QR pass behind.
    const { count: revokedPasses } = await tx.visitorPass.updateMany({
      where: { visitId: id, revokedAt: null },
      data: { revokedAt: new Date(), revokedById: ctx.actor.id, revokeReason: input.reason ?? 'Visit cancelled' },
    });
    await writeAudit(tx, {
      actorId: ctx.actor.id,
      action: 'visit.cancel',
      entityType: 'visit',
      entityId: id,
      propertyId: current.propertyId,
      metadata: { revokedPasses, ...(input.reason ? { reason: input.reason } : {}) },
      ip: ctx.ip,
      requestId: ctx.requestId,
    });
    return toVisitDto(await tx.visit.findUniqueOrThrow({ where: { id }, include: visitInclude }));
  });
}
