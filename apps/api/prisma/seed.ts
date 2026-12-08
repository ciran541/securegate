/**
 * Development seed data: FICTIONAL people, places and events.
 *
 *   [Windows PowerShell]  pnpm --filter @securegate/api db:seed
 *
 * Safe to run more than once:
 *  - properties, units, checkpoints and users are upserted (matched by code / label / name / email);
 *    existing users keep their current password;
 *  - the 14-day visit history is only generated when the visits table is empty.
 * Refuses to run when NODE_ENV=production.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import { config } from 'dotenv';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';
import type { AccessDenyReason, CheckpointType, PropertyType, VisitStatus } from '../src/generated/prisma/enums.js';

const here = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(here, '../../../.env'), quiet: true });

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV=production. Seed data and its shared password are for development only.');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Create .env in the repo root (copy .env.example).');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

/** The password of every seeded account. Development only; documented in docs/03. */
export const SEED_PASSWORD = 'SecureGate-dev-2026';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Tiny deterministic random generator, so every fresh seed produces the same history. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261207);
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T;

// ---- Places ---------------------------------------------------------------------------

interface PropertySeed {
  code: string;
  name: string;
  type: PropertyType;
  address: string;
  units: string[];
  checkpoints: { name: string; type: CheckpointType; hasGate: boolean }[];
}

const PROPERTIES: PropertySeed[] = [
  {
    code: 'HBT',
    name: 'Harbourview Tower',
    type: 'RESIDENTIAL',
    address: '88 Jalan Contoh, 50000 Kuala Lumpur (fictional address)',
    units: ['Tower A-12-03', 'Tower A-15-07', 'Tower B-03-11', 'Tower B-20-01'],
    checkpoints: [
      { name: 'Main Gate', type: 'MAIN_GATE', hasGate: true },
      { name: 'Vehicle Barrier', type: 'VEHICLE_BARRIER', hasGate: true },
      { name: 'Lobby Desk', type: 'LOBBY_DESK', hasGate: false },
    ],
  },
  {
    code: 'NBP',
    name: 'Northbridge Plaza',
    type: 'OFFICE',
    address: '12 Persiaran Sampel, 47800 Petaling Jaya (fictional address)',
    units: ['Level 7 – Kestrel Analytics', 'Level 12 – Bluefin Legal'],
    checkpoints: [
      { name: 'Main Entrance', type: 'PEDESTRIAN_GATE', hasGate: true },
      { name: 'Car Park Barrier', type: 'VEHICLE_BARRIER', hasGate: true },
      { name: 'Reception', type: 'LOBBY_DESK', hasGate: false },
    ],
  },
];

// ---- People -----------------------------------------------------------------------------
// Phone numbers use the 555-01xx range, which is reserved for fiction.

interface UserSeed {
  email: string;
  fullName: string;
  phone: string;
  role: 'ADMIN' | 'GUARD' | 'RESIDENT';
  properties?: string[]; // guard: property codes
  unit?: [string, string]; // resident: [property code, unit label]
}

const USERS: UserSeed[] = [
  { email: 'admin@securegate.test', fullName: 'Aisha Rahman', phone: '+1-202-555-0101', role: 'ADMIN' },
  { email: 'daniel.tan@securegate.test', fullName: 'Daniel Tan', phone: '+1-202-555-0111', role: 'GUARD', properties: ['HBT'] },
  { email: 'priya.nair@securegate.test', fullName: 'Priya Nair', phone: '+1-202-555-0112', role: 'GUARD', properties: ['NBP'] },
  { email: 'hafiz.ismail@securegate.test', fullName: 'Hafiz Ismail', phone: '+1-202-555-0113', role: 'GUARD', properties: ['HBT', 'NBP'] },
  { email: 'sarah.lim@securegate.test', fullName: 'Sarah Lim', phone: '+1-202-555-0121', role: 'RESIDENT', unit: ['HBT', 'Tower A-12-03'] },
  { email: 'kumar.raj@securegate.test', fullName: 'Kumar Raj', phone: '+1-202-555-0122', role: 'RESIDENT', unit: ['HBT', 'Tower B-03-11'] },
  { email: 'emily.wong@securegate.test', fullName: 'Emily Wong', phone: '+1-202-555-0123', role: 'RESIDENT', unit: ['NBP', 'Level 7 – Kestrel Analytics'] },
  { email: 'jason.lee@securegate.test', fullName: 'Jason Lee', phone: '+1-202-555-0124', role: 'RESIDENT', unit: ['NBP', 'Level 12 – Bluefin Legal'] },
];

const FIRST = ['Ali', 'Mei', 'Ravi', 'Nur', 'Chen', 'Siti', 'Arun', 'Grace', 'Imran', 'Lina', 'Marcus', 'Farah', 'Ken', 'Zara', 'Omar'];
const LAST = ['Hassan', 'Ong', 'Kumar', 'Aziz', 'Goh', 'Yusof', 'Pillai', 'Teo', 'Rahim', 'Chua'];
const COMPANIES = [null, null, 'Swift Couriers (fictional)', 'BrightFix Plumbing (fictional)', 'Kopi Corner Catering (fictional)'];
const PURPOSES = ['Family visit', 'Parcel delivery', 'Maintenance work', 'Business meeting', 'Interview', 'Food delivery'];

async function seedPlaces() {
  const result = new Map<string, { id: string; units: Map<string, string>; checkpoints: Map<string, { id: string; hasGate: boolean }> }>();
  for (const p of PROPERTIES) {
    const property = await prisma.property.upsert({
      where: { code: p.code },
      update: { name: p.name, type: p.type, address: p.address },
      create: { code: p.code, name: p.name, type: p.type, address: p.address, timezone: 'Asia/Kuala_Lumpur' },
    });
    const units = new Map<string, string>();
    for (const label of p.units) {
      const unit = await prisma.unit.upsert({
        where: { propertyId_label: { propertyId: property.id, label } },
        update: {},
        create: { propertyId: property.id, label },
      });
      units.set(label, unit.id);
    }
    const checkpoints = new Map<string, { id: string; hasGate: boolean }>();
    for (const c of p.checkpoints) {
      const checkpoint = await prisma.checkpoint.upsert({
        where: { propertyId_name: { propertyId: property.id, name: c.name } },
        update: {},
        create: { propertyId: property.id, name: c.name, type: c.type, hasGate: c.hasGate },
      });
      checkpoints.set(c.name, { id: checkpoint.id, hasGate: checkpoint.hasGate });
    }
    result.set(p.code, { id: property.id, units, checkpoints });
  }
  return result;
}

async function seedUsers(places: Awaited<ReturnType<typeof seedPlaces>>) {
  const passwordHash = await argon2.hash(SEED_PASSWORD);
  const users = new Map<string, { id: string; seed: UserSeed }>();
  for (const u of USERS) {
    const unitId = u.unit ? places.get(u.unit[0])?.units.get(u.unit[1]) ?? null : null;
    const user = await prisma.user.upsert({
      where: { email: u.email },
      // Existing accounts keep their password (you may have changed it in an exercise).
      update: { fullName: u.fullName, phone: u.phone, role: u.role, unitId, isActive: true },
      create: { email: u.email, passwordHash, fullName: u.fullName, phone: u.phone, role: u.role, unitId },
    });
    for (const code of u.properties ?? []) {
      const propertyId = places.get(code)?.id;
      if (!propertyId) continue;
      await prisma.guardAssignment.upsert({
        where: { guardId_propertyId: { guardId: user.id, propertyId } },
        update: {},
        create: { guardId: user.id, propertyId },
      });
    }
    users.set(u.email, { id: user.id, seed: u });
  }
  return users;
}

async function seedHistory(
  places: Awaited<ReturnType<typeof seedPlaces>>,
  users: Awaited<ReturnType<typeof seedUsers>>,
) {
  const adminId = users.get('admin@securegate.test')!.id;
  const now = Date.now();

  // 30 visitors, reused across visits
  const visitors: Prisma.VisitorCreateManyInput[] = Array.from({ length: 30 }, (_, i) => ({
    id: randomUUID(),
    fullName: `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`,
    phone: `+1-303-555-01${String(i + 10).padStart(2, '0')}`,
    company: pick(COMPANIES),
    idLast4: String(1000 + ((i * 373) % 9000)).slice(-4),
    createdById: adminId,
    createdAt: new Date(now - 20 * DAY),
  }));
  await prisma.visitor.createMany({ data: visitors });

  const visits: Prisma.VisitCreateManyInput[] = [];
  const passes: Prisma.VisitorPassCreateManyInput[] = [];
  const accessEvents: Prisma.AccessEventCreateManyInput[] = [];
  const gateEvents: Prisma.GateEventCreateManyInput[] = [];

  for (const p of PROPERTIES) {
    const place = places.get(p.code)!;
    const residents = [...users.values()].filter((u) => u.seed.unit?.[0] === p.code);
    const guards = [...users.values()].filter((u) => u.seed.properties?.includes(p.code));
    const gate = place.checkpoints.get(p.checkpoints[0]!.name)!;
    const insideNow = new Set<string>(); // visitor ids CHECKED_IN at this property

    for (let daysAgo = 13; daysAgo >= 0; daysAgo--) {
      const count = randInt(2, 5);
      for (let n = 0; n < count; n++) {
        const visitor = pick(visitors);
        const resident = rand() < 0.75 ? pick(residents) : undefined;
        const unitId = resident ? place.units.get(resident.seed.unit![1])! : pick([...place.units.values()]);
        const guard = pick(guards);
        const preRegistered = Boolean(resident);

        let status: VisitStatus;
        let arrival: number;
        if (daysAgo > 0) {
          arrival = now - daysAgo * DAY - randInt(1, 9) * HOUR;
          const r = rand();
          status = r < 0.75 ? 'CHECKED_OUT' : r < 0.85 ? 'CANCELLED' : r < 0.93 ? 'DENIED' : 'EXPECTED';
        } else {
          const r = rand();
          if (r < 0.4 && !insideNow.has(visitor.id!)) {
            status = 'CHECKED_IN';
            arrival = now - randInt(1, 3) * HOUR;
            insideNow.add(visitor.id!);
          } else if (r < 0.7) {
            status = 'EXPECTED';
            arrival = now + randInt(1, 5) * HOUR;
          } else {
            status = 'CHECKED_OUT';
            arrival = now - randInt(4, 8) * HOUR;
          }
        }

        const visitId = randomUUID();
        const checkedIn = status === 'CHECKED_IN' || status === 'CHECKED_OUT';
        const checkInAt = new Date(arrival + randInt(0, 20) * 60_000);
        const checkOutAt = new Date(checkInAt.getTime() + randInt(30, 180) * 60_000);

        visits.push({
          id: visitId,
          visitorId: visitor.id!,
          propertyId: place.id,
          unitId,
          hostUserId: resident?.id ?? null,
          source: preRegistered ? 'PRE_REGISTERED' : 'WALK_IN',
          purpose: pick(PURPOSES),
          vehiclePlate: rand() < 0.3 ? `W${pick(['A', 'B', 'C'])}${pick(['X', 'Y'])} ${randInt(1000, 9999)}` : null,
          expectedArrivalAt: new Date(arrival),
          status,
          checkedInAt: checkedIn ? checkInAt : null,
          checkedOutAt: status === 'CHECKED_OUT' ? checkOutAt : null,
          checkInCheckpointId: checkedIn ? gate.id : null,
          checkOutCheckpointId: status === 'CHECKED_OUT' ? gate.id : null,
          checkedInById: checkedIn ? guard.id : null,
          checkedOutById: status === 'CHECKED_OUT' ? guard.id : null,
          createdById: resident?.id ?? guard.id,
          createdAt: new Date(arrival - (preRegistered ? randInt(2, 30) * HOUR : 0)),
        });

        let passId: string | null = null;
        if (preRegistered) {
          passId = randomUUID();
          passes.push({
            id: passId,
            visitId,
            validFrom: new Date(arrival - 2 * HOUR),
            validUntil: new Date(arrival + 8 * HOUR),
            issuedById: resident!.id,
            issuedAt: new Date(arrival - 3 * HOUR),
            revokedAt: status === 'CANCELLED' ? new Date(arrival - HOUR) : null,
            revokedById: status === 'CANCELLED' ? resident!.id : null,
            revokeReason: status === 'CANCELLED' ? 'Visit cancelled by host' : null,
            lastScannedAt: checkedIn ? checkInAt : null,
          });
        }

        if (checkedIn) {
          accessEvents.push({ checkpointId: gate.id, propertyId: place.id, actorId: guard.id, passId, visitId, result: 'GRANTED', createdAt: checkInAt });
          const t = checkInAt.getTime();
          gateEvents.push(
            { checkpointId: gate.id, command: 'AUTO_OPEN', fromState: 'CLOSED', toState: 'OPENING', success: true, actorId: guard.id, visitId, createdAt: new Date(t) },
            { checkpointId: gate.id, command: 'MOVEMENT_COMPLETE', fromState: 'OPENING', toState: 'OPEN', success: true, createdAt: new Date(t + 2_000) },
            { checkpointId: gate.id, command: 'AUTO_CLOSE', fromState: 'OPEN', toState: 'CLOSING', success: true, createdAt: new Date(t + 10_000) },
            { checkpointId: gate.id, command: 'MOVEMENT_COMPLETE', fromState: 'CLOSING', toState: 'CLOSED', success: true, createdAt: new Date(t + 12_000) },
          );
        }
        if (status === 'DENIED') {
          const reason: AccessDenyReason = pick(['VISITOR_BLOCKED', 'PASS_EXPIRED', 'PASS_REVOKED']);
          accessEvents.push({ checkpointId: gate.id, propertyId: place.id, actorId: guard.id, passId, visitId, result: 'DENIED', denyReason: reason, createdAt: new Date(arrival) });
        }
      }

      // Every other day: a forged or garbled QR code someone tried to use
      if (daysAgo % 2 === 0) {
        accessEvents.push({
          checkpointId: gate.id,
          propertyId: place.id,
          actorId: pick(guards).id,
          passId: null,
          visitId: null,
          result: 'DENIED',
          denyReason: pick(['PASS_SIGNATURE_INVALID', 'PASS_MALFORMED']),
          createdAt: new Date(now - daysAgo * DAY - randInt(1, 8) * HOUR),
        });
      }
    }

    // A simulated gate fault three days ago, reset by a guard
    const faultAt = now - 3 * DAY - 2 * HOUR;
    gateEvents.push(
      { checkpointId: gate.id, command: 'SIMULATE_FAULT', fromState: 'CLOSED', toState: 'ERROR', success: true, errorCode: 'SIMULATED_FAULT', actorId: guards[0]!.id, createdAt: new Date(faultAt) },
      { checkpointId: gate.id, command: 'OPEN', fromState: 'ERROR', toState: 'ERROR', success: false, errorCode: 'GATE_IN_ERROR', actorId: guards[0]!.id, createdAt: new Date(faultAt + 60_000) },
      { checkpointId: gate.id, command: 'RESET', fromState: 'ERROR', toState: 'CLOSED', success: true, actorId: guards[0]!.id, createdAt: new Date(faultAt + 120_000) },
    );
  }

  await prisma.visit.createMany({ data: visits });
  await prisma.visitorPass.createMany({ data: passes });
  await prisma.accessEvent.createMany({ data: accessEvents });
  await prisma.gateEvent.createMany({ data: gateEvents });

  // Restrictions: one visitor blocked everywhere, one on the watchlist at the office block
  const nbp = places.get('NBP')!;
  await prisma.visitorRestriction.createMany({
    data: [
      { visitorId: visitors[29]!.id!, type: 'BLOCKED', reason: 'Aggressive behaviour towards staff (fictional record)', createdById: adminId },
      { visitorId: visitors[28]!.id!, propertyId: nbp.id, type: 'WATCHLIST', reason: 'Escort required on all floors (fictional record)', createdById: adminId },
    ],
  });

  // Incidents in different states
  const hbt = places.get('HBT')!;
  const daniel = users.get('daniel.tan@securegate.test')!.id;
  const priya = users.get('priya.nair@securegate.test')!.id;
  await prisma.incident.createMany({
    data: [
      { propertyId: hbt.id, checkpointId: hbt.checkpoints.get('Main Gate')!.id, reportedById: daniel, category: 'TAILGATING', severity: 'MEDIUM', status: 'OPEN', title: 'Second person followed a visitor through the gate', description: 'A second person walked in behind a checked-in visitor without stopping at the desk.', occurredAt: new Date(now - 5 * HOUR) },
      { propertyId: hbt.id, checkpointId: hbt.checkpoints.get('Vehicle Barrier')!.id, reportedById: daniel, category: 'EQUIPMENT_FAULT', severity: 'LOW', status: 'RESOLVED', title: 'Barrier arm stuck half-open', description: 'Barrier stopped mid-movement. Reset from the app fixed it.', occurredAt: new Date(now - 3 * DAY), resolutionNotes: 'Reset performed; technician check booked.', resolvedAt: new Date(now - 3 * DAY + HOUR), updatedById: adminId },
      { propertyId: nbp.id, checkpointId: nbp.checkpoints.get('Main Entrance')!.id, reportedById: priya, category: 'SUSPICIOUS_ACTIVITY', severity: 'HIGH', status: 'INVESTIGATING', title: 'Person photographing the access panel', description: 'An unknown person photographed the entrance keypad and left when approached.', occurredAt: new Date(now - DAY - 4 * HOUR), updatedById: adminId },
      { propertyId: nbp.id, reportedById: priya, category: 'MEDICAL', severity: 'CRITICAL', status: 'CLOSED', title: 'Visitor fainted in reception', description: 'Visitor felt unwell and fainted. First aid given; ambulance called.', occurredAt: new Date(now - 9 * DAY), resolutionNotes: 'Visitor recovered; follow-up call made.', resolvedAt: new Date(now - 9 * DAY + 2 * HOUR), updatedById: adminId },
    ],
  });

  return { visitors: visitors.length, visits: visits.length, passes: passes.length, accessEvents: accessEvents.length, gateEvents: gateEvents.length };
}

async function main() {
  const places = await seedPlaces();
  const users = await seedUsers(places);

  const existingVisits = await prisma.visit.count();
  const history = existingVisits === 0 ? await seedHistory(places, users) : null;

  await prisma.auditLog.create({
    data: { action: 'system.seed', entityType: 'system', metadata: { historyGenerated: history !== null } },
  });

  console.log('\nSeed complete (all data is fictional).');
  console.log(`  properties: ${places.size}, users: ${users.size}`);
  console.log(
    history
      ? `  history: ${history.visitors} visitors, ${history.visits} visits, ${history.passes} passes, ${history.accessEvents} access events, ${history.gateEvents} gate events`
      : `  history: skipped (${existingVisits} visits already exist)`,
  );
  console.log(`\n  Log in with any of these (password for NEW accounts: ${SEED_PASSWORD}):`);
  for (const u of USERS) console.log(`    ${u.role.padEnd(8)} ${u.email}`);
  console.log('');
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
