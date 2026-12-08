/**
 * Properties (buildings/sites).
 * ADMIN: everything. GUARD: read assigned properties. RESIDENT: read their own property.
 */
import type {
  CreatePropertyRequest,
  ListPropertiesQuery,
  PageMeta,
  Property,
  UpdatePropertyRequest,
} from '@securegate/shared';
import { writeAudit } from '../../lib/audit.js';
import type { RequestContext } from '../../lib/context.js';
import { conflict, notFound } from '../../lib/errors.js';
import { pageArgs, pageMeta } from '../../lib/pagination.js';
import { isUniqueViolation, prisma, type Prisma } from '../../lib/prisma.js';
import { canAccessProperty, isAdmin } from '../../lib/scope.js';

type PropertyRow = Prisma.PropertyGetPayload<object>;

export function toPropertyDto(p: PropertyRow): Property {
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    type: p.type,
    address: p.address,
    timezone: p.timezone,
    isActive: p.isActive,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

const codeTaken = (code: string) => conflict(`A property with code ${code} already exists.`);

export async function list(
  ctx: RequestContext,
  query: ListPropertiesQuery,
): Promise<{ data: Property[]; meta: PageMeta }> {
  const where: Prisma.PropertyWhereInput = {
    // Scope first: non-admins only ever see their own properties.
    ...(isAdmin(ctx.actor) ? {} : { id: { in: ctx.actor.propertyIds } }),
    type: query.type,
    isActive: query.isActive,
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { code: { contains: query.search, mode: 'insensitive' } },
            { address: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.property.findMany({
      where,
      orderBy: [{ [query.sort.field]: query.sort.direction }, { id: 'asc' }],
      ...pageArgs(query),
    }),
    prisma.property.count({ where }),
  ]);
  return { data: rows.map(toPropertyDto), meta: pageMeta(query, total) };
}

export async function getById(ctx: RequestContext, id: string): Promise<Property> {
  // Out of scope looks exactly like "does not exist".
  if (!canAccessProperty(ctx.actor, id)) throw notFound('Property');
  const property = await prisma.property.findUnique({ where: { id } });
  if (!property) throw notFound('Property');
  return toPropertyDto(property);
}

export async function create(ctx: RequestContext, input: CreatePropertyRequest): Promise<Property> {
  try {
    const property = await prisma.$transaction(async (tx) => {
      const created = await tx.property.create({ data: input });
      await writeAudit(tx, {
        actorId: ctx.actor.id,
        action: 'property.create',
        entityType: 'property',
        entityId: created.id,
        propertyId: created.id,
        metadata: { code: created.code, name: created.name },
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return created;
    });
    return toPropertyDto(property);
  } catch (err) {
    if (isUniqueViolation(err)) throw codeTaken(input.code);
    throw err;
  }
}

export async function update(ctx: RequestContext, id: string, input: UpdatePropertyRequest): Promise<Property> {
  const existing = await prisma.property.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw notFound('Property');
  try {
    const property = await prisma.$transaction(async (tx) => {
      const updated = await tx.property.update({ where: { id }, data: input });
      await writeAudit(tx, {
        actorId: ctx.actor.id,
        action: 'property.update',
        entityType: 'property',
        entityId: id,
        propertyId: id,
        metadata: { changedFields: Object.keys(input) },
        ip: ctx.ip,
        requestId: ctx.requestId,
      });
      return updated;
    });
    return toPropertyDto(property);
  } catch (err) {
    if (isUniqueViolation(err) && input.code) throw codeTaken(input.code);
    throw err;
  }
}
