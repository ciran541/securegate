/**
 * Role check, placed on each route AFTER authenticate:
 *
 *   router.get('/users', authenticate, authorize('ADMIN'), ...)
 *
 * Wrong role → 403 FORBIDDEN. (Whether a specific record is in the caller's scope is a
 * different question, answered in the service with a 404.)
 */
import type { Request, RequestHandler } from 'express';
import type { Role } from '@securegate/shared';
import type { Actor } from '../lib/context.js';
import { forbidden, unauthenticated } from '../lib/errors.js';

export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.actor) throw unauthenticated();
    if (!roles.includes(req.actor.role)) throw forbidden();
    next();
  };
}

/** For controllers behind `authenticate`: returns the actor or fails loudly if the route is miswired. */
export function requireActor(req: Request): Actor {
  if (!req.actor) throw new Error('requireActor(): route is missing the authenticate middleware');
  return req.actor;
}
