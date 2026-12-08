/**
 * Who is making the request, in a form services can use without knowing about Express.
 */
import type { Role } from '@securegate/shared';

export interface Actor {
  id: string;
  email: string;
  role: Role;
  /** RESIDENT only. */
  unitId: string | null;
  /**
   * Properties this actor may see.
   * GUARD: assigned properties. RESIDENT: their unit's property. ADMIN: [] (unrestricted,
   * see lib/scope.ts; never read this list for admins).
   */
  propertyIds: string[];
  /** The login session (refresh-token family) this access token belongs to. */
  sessionId: string;
}

/** Passed from controllers to services. */
export interface RequestContext {
  actor: Actor;
  ip: string | undefined;
  requestId: string;
}

/** For unauthenticated flows (login, refresh). */
export interface ClientInfo {
  ip: string | undefined;
  requestId: string;
  userAgent: string | undefined;
}
