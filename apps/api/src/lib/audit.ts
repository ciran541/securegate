/**
 * Append-only audit trail: "who did what, to which record, when, from where".
 *
 * Call it inside the same transaction as the change it describes, so a change can never be
 * saved without its audit record (or the other way round).
 */
import type { Db, Prisma } from './prisma.js';

export interface AuditEntry {
  actorId: string | null;
  /** Dotted verb, e.g. "auth.login", "user.update". */
  action: string;
  entityType: string;
  entityId?: string | null;
  propertyId?: string | null;
  /** Small, non-sensitive facts. NEVER passwords, tokens or QR payloads. */
  metadata?: Prisma.InputJsonObject;
  ip?: string | undefined;
  requestId?: string | undefined;
}

export async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      propertyId: entry.propertyId ?? null,
      metadata: entry.metadata ?? {},
      ip: entry.ip ?? null,
      requestId: entry.requestId ?? null,
    },
  });
}
