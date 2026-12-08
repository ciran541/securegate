/**
 * Test data helpers. Every test file starts from an empty database (resetDatabase) and
 * builds exactly the data it needs. All people and emails are fictional.
 */
import argon2 from 'argon2';
import type { Role } from '@securegate/shared';
import { prisma } from '../../src/lib/prisma.js';

export const TEST_PASSWORD = 'Correct-Horse-42';
// Hashing is deliberately slow; hash the shared test password once per file.
let hashPromise: Promise<string> | undefined;
const testPasswordHash = () => (hashPromise ??= argon2.hash(TEST_PASSWORD));

/** Empties every application table (keeps the migration history). */
export async function resetDatabase(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

let counter = 0;
const next = () => ++counter;

export async function createProperty(overrides: Partial<{ name: string; code: string; isActive: boolean }> = {}) {
  const n = next();
  return prisma.property.create({
    data: {
      name: overrides.name ?? `Test Property ${n}`,
      code: overrides.code ?? `TP${n}`,
      type: 'RESIDENTIAL',
      address: `${n} Example Street (fictional)`,
      timezone: 'Asia/Kuala_Lumpur',
      isActive: overrides.isActive ?? true,
    },
  });
}

export async function createUnit(propertyId: string, label = `Unit ${next()}`) {
  return prisma.unit.create({ data: { propertyId, label } });
}

export async function createCheckpoint(propertyId: string, name = `Gate ${next()}`) {
  return prisma.checkpoint.create({ data: { propertyId, name, type: 'MAIN_GATE', hasGate: true } });
}

export async function createUser(
  role: Role,
  options: { unitId?: string; propertyIds?: string[]; isActive?: boolean; email?: string } = {},
) {
  const n = next();
  return prisma.user.create({
    data: {
      email: options.email ?? `${role.toLowerCase()}${n}@securegate.test`,
      passwordHash: await testPasswordHash(),
      fullName: `Test ${role.toLowerCase()} ${n}`,
      role,
      unitId: options.unitId ?? null,
      isActive: options.isActive ?? true,
      guardAssignments: { create: (options.propertyIds ?? []).map((propertyId) => ({ propertyId })) },
    },
  });
}

/**
 * The standard two-property world used by most tests:
 *   property A (unitA, checkpointA)  ← guardA works here, residentA lives here
 *   property B (unitB, checkpointB)  ← guardB works here, residentB lives here
 *   admin sees everything
 */
export async function createWorld() {
  const propertyA = await createProperty({ name: 'Alpha Tower', code: 'ALPHA' });
  const propertyB = await createProperty({ name: 'Bravo Plaza', code: 'BRAVO' });
  const unitA = await createUnit(propertyA.id, 'A-01-01');
  const unitB = await createUnit(propertyB.id, 'B-01-01');
  const checkpointA = await createCheckpoint(propertyA.id, 'Alpha Main Gate');
  const checkpointB = await createCheckpoint(propertyB.id, 'Bravo Main Gate');
  const admin = await createUser('ADMIN', { email: 'admin@securegate.test' });
  const guardA = await createUser('GUARD', { email: 'guard.a@securegate.test', propertyIds: [propertyA.id] });
  const guardB = await createUser('GUARD', { email: 'guard.b@securegate.test', propertyIds: [propertyB.id] });
  const residentA = await createUser('RESIDENT', { email: 'resident.a@securegate.test', unitId: unitA.id });
  const residentB = await createUser('RESIDENT', { email: 'resident.b@securegate.test', unitId: unitB.id });
  return { propertyA, propertyB, unitA, unitB, checkpointA, checkpointB, admin, guardA, guardB, residentA, residentB };
}
export type World = Awaited<ReturnType<typeof createWorld>>;
