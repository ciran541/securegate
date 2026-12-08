/**
 * Enum values shared by every app.
 *
 * These MUST match the enums in apps/api/prisma/schema.prisma. A unit test in the API
 * (src/lib/enums-sync.test.ts) fails if the two drift apart.
 *
 * Each enum is a plain readonly array (usable in React Native and the browser) plus a
 * Zod schema for validation and a TypeScript union type.
 */
import { z } from 'zod';

export const ROLES = ['ADMIN', 'GUARD', 'RESIDENT'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const PROPERTY_TYPES = ['RESIDENTIAL', 'OFFICE', 'COMMERCIAL'] as const;
export const PropertyTypeSchema = z.enum(PROPERTY_TYPES);
export type PropertyType = z.infer<typeof PropertyTypeSchema>;

export const CHECKPOINT_TYPES = [
  'MAIN_GATE',
  'VEHICLE_BARRIER',
  'PEDESTRIAN_GATE',
  'LOBBY_DESK',
] as const;
export const CheckpointTypeSchema = z.enum(CHECKPOINT_TYPES);
export type CheckpointType = z.infer<typeof CheckpointTypeSchema>;

export const GATE_STATES = ['CLOSED', 'OPENING', 'OPEN', 'CLOSING', 'ERROR'] as const;
export const GateStateSchema = z.enum(GATE_STATES);
export type GateState = z.infer<typeof GateStateSchema>;

export const GATE_COMMANDS = [
  'OPEN',
  'CLOSE',
  'RESET',
  'SIMULATE_FAULT',
  // System triggers (written to gate_events by the simulator, never sent by a client)
  'AUTO_OPEN',
  'AUTO_CLOSE',
  'MOVEMENT_COMPLETE',
  'INTERRUPTED',
] as const;
export const GateCommandSchema = z.enum(GATE_COMMANDS);
export type GateCommand = z.infer<typeof GateCommandSchema>;

export const VISIT_STATUSES = [
  'EXPECTED',
  'CHECKED_IN',
  'CHECKED_OUT',
  'CANCELLED',
  'DENIED',
] as const;
export const VisitStatusSchema = z.enum(VISIT_STATUSES);
export type VisitStatus = z.infer<typeof VisitStatusSchema>;

export const VISIT_SOURCES = ['PRE_REGISTERED', 'WALK_IN'] as const;
export const VisitSourceSchema = z.enum(VISIT_SOURCES);
export type VisitSource = z.infer<typeof VisitSourceSchema>;

export const ACCESS_RESULTS = ['GRANTED', 'DENIED'] as const;
export const AccessResultSchema = z.enum(ACCESS_RESULTS);
export type AccessResult = z.infer<typeof AccessResultSchema>;

export const ACCESS_DENY_REASONS = [
  'PASS_MALFORMED',
  'PASS_SIGNATURE_INVALID',
  'PASS_NOT_FOUND',
  'PASS_REVOKED',
  'PASS_EXPIRED',
  'PASS_NOT_YET_VALID',
  'WRONG_PROPERTY',
  'VISITOR_BLOCKED',
  'ALREADY_CHECKED_IN',
  'VISIT_COMPLETED',
  'VISIT_CANCELLED',
] as const;
export const AccessDenyReasonSchema = z.enum(ACCESS_DENY_REASONS);
export type AccessDenyReason = z.infer<typeof AccessDenyReasonSchema>;

export const RESTRICTION_TYPES = ['BLOCKED', 'WATCHLIST'] as const;
export const RestrictionTypeSchema = z.enum(RESTRICTION_TYPES);
export type RestrictionType = z.infer<typeof RestrictionTypeSchema>;

export const INCIDENT_CATEGORIES = [
  'UNAUTHORIZED_ACCESS',
  'TAILGATING',
  'SUSPICIOUS_ACTIVITY',
  'PROPERTY_DAMAGE',
  'THEFT',
  'MEDICAL',
  'FIRE_SAFETY',
  'EQUIPMENT_FAULT',
  'OTHER',
] as const;
export const IncidentCategorySchema = z.enum(INCIDENT_CATEGORIES);
export type IncidentCategory = z.infer<typeof IncidentCategorySchema>;

export const INCIDENT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const IncidentSeveritySchema = z.enum(INCIDENT_SEVERITIES);
export type IncidentSeverity = z.infer<typeof IncidentSeveritySchema>;

export const INCIDENT_STATUSES = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED'] as const;
export const IncidentStatusSchema = z.enum(INCIDENT_STATUSES);
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;

/** Which kind of client a session belongs to. Decides where the refresh token travels. */
export const CLIENT_TYPES = ['web', 'mobile'] as const;
export const ClientTypeSchema = z.enum(CLIENT_TYPES);
export type ClientType = z.infer<typeof ClientTypeSchema>;
