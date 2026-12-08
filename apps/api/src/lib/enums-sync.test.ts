/**
 * The enums in packages/shared (used by the web and mobile apps) must match the database
 * enums in prisma/schema.prisma. If someone adds a value in one place only, this fails.
 */
import * as shared from '@securegate/shared';
import { describe, expect, it } from 'vitest';
import * as db from '../generated/prisma/enums.js';

const pairs: [string, Record<string, string>, readonly string[]][] = [
  ['Role', db.Role, shared.ROLES],
  ['PropertyType', db.PropertyType, shared.PROPERTY_TYPES],
  ['CheckpointType', db.CheckpointType, shared.CHECKPOINT_TYPES],
  ['GateState', db.GateState, shared.GATE_STATES],
  ['GateCommand', db.GateCommand, shared.GATE_COMMANDS],
  ['VisitStatus', db.VisitStatus, shared.VISIT_STATUSES],
  ['VisitSource', db.VisitSource, shared.VISIT_SOURCES],
  ['AccessResult', db.AccessResult, shared.ACCESS_RESULTS],
  ['AccessDenyReason', db.AccessDenyReason, shared.ACCESS_DENY_REASONS],
  ['RestrictionType', db.RestrictionType, shared.RESTRICTION_TYPES],
  ['IncidentCategory', db.IncidentCategory, shared.INCIDENT_CATEGORIES],
  ['IncidentSeverity', db.IncidentSeverity, shared.INCIDENT_SEVERITIES],
  ['IncidentStatus', db.IncidentStatus, shared.INCIDENT_STATUSES],
];

describe('shared enums match the Prisma schema', () => {
  it.each(pairs)('%s', (_name, prismaEnum, sharedValues) => {
    expect([...sharedValues].sort()).toEqual(Object.values(prismaEnum).sort());
  });
});
