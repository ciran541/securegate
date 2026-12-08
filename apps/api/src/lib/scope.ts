/**
 * Property scope: which properties' data an actor may see.
 *
 *   ADMIN    → every property
 *   GUARD    → the properties they are assigned to
 *   RESIDENT → the property their unit belongs to
 *
 * Role checks ("may a guard call this endpoint at all?") happen in route middleware
 * (authorize). Scope checks ("may THIS guard see THIS property?") happen in services, using
 * these helpers. Out of scope = 404, exactly like "does not exist".
 */
import type { Actor } from './context.js';
import { notFound } from './errors.js';

export const isAdmin = (actor: Actor) => actor.role === 'ADMIN';

export function canAccessProperty(actor: Actor, propertyId: string): boolean {
  return isAdmin(actor) || actor.propertyIds.includes(propertyId);
}

/** Throws 404 if the property is outside the actor's scope. */
export function assertPropertyInScope(actor: Actor, propertyId: string, what = 'Property'): void {
  if (!canAccessProperty(actor, propertyId)) throw notFound(what);
}

/**
 * A Prisma filter for a `propertyId` column: `undefined` (no filter) for admins, otherwise
 * `{ in: [...] }`. Use as `where: { propertyId: propertyIdFilter(actor) }`.
 */
export function propertyIdFilter(actor: Actor): { in: string[] } | undefined {
  return isAdmin(actor) ? undefined : { in: actor.propertyIds };
}
