/**
 * Builds the plain objects that controllers hand to services, so services stay free of Express.
 */
import type { Request } from 'express';
import { requireActor } from '../middleware/authorize.js';
import type { ClientInfo, RequestContext } from './context.js';

/** For routes behind `authenticate`. */
export const requestContext = (req: Request): RequestContext => ({
  actor: requireActor(req),
  ip: req.ip,
  requestId: String(req.id),
});

/** For public routes (login, refresh). */
export const clientInfo = (req: Request): ClientInfo => ({
  ip: req.ip,
  requestId: String(req.id),
  userAgent: req.get('user-agent'),
});
