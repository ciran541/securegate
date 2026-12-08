/**
 * Visitors (people) and visits (occasions).
 * Check-in, check-out, deny and passes arrive in Phase 5.
 */
import { z } from 'zod';
import { VisitSourceSchema, VisitStatusSchema } from '../enums.js';
import {
  EmailSchema,
  PaginationQuerySchema,
  PhoneSchema,
  SearchSchema,
  nonEmpty,
  sortSchema,
} from './common.js';

const IsoDateTime = z.iso.datetime({ offset: true, error: 'Use an ISO date-time, e.g. 2026-12-08T15:00:00+08:00' });

/** Vehicle plates are stored upper-case without surrounding spaces: " wxy 1234 " → "WXY 1234". */
export const VehiclePlateSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9 -]{2,15}$/, { error: '2–15 letters, digits, spaces or dashes' });

// ---- Visitors ---------------------------------------------------------------------

export const VisitorSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  company: z.string().nullable(),
  idLast4: z.string().nullable(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Visitor = z.infer<typeof VisitorSchema>;

export const CreateVisitorRequestSchema = z.object({
  fullName: nonEmpty(120),
  phone: PhoneSchema,
  email: EmailSchema.optional(),
  company: nonEmpty(120).optional(),
  /** Data minimisation: only the last 4 characters of an ID document. */
  idLast4: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4}$/, { error: 'Exactly the last 4 letters or digits' })
    .optional(),
});
export type CreateVisitorRequest = z.infer<typeof CreateVisitorRequestSchema>;

export const UpdateVisitorRequestSchema = z
  .object({
    fullName: nonEmpty(120).optional(),
    phone: PhoneSchema.optional(),
    email: EmailSchema.nullable().optional(),
    company: nonEmpty(120).nullable().optional(),
    idLast4: CreateVisitorRequestSchema.shape.idLast4.unwrap().nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: 'Provide at least one field to update',
  });
export type UpdateVisitorRequest = z.infer<typeof UpdateVisitorRequestSchema>;

export const ListVisitorsQuerySchema = PaginationQuerySchema.extend({
  /** Matches name, phone, or the plate of any of the visitor's visits. */
  search: SearchSchema,
  sort: sortSchema(['fullName', 'createdAt'], 'fullName:asc'),
});
export type ListVisitorsQuery = z.infer<typeof ListVisitorsQuerySchema>;

// ---- Visits -----------------------------------------------------------------------

export const VisitSchema = z.object({
  id: z.uuid(),
  status: VisitStatusSchema,
  source: VisitSourceSchema,
  purpose: z.string(),
  vehiclePlate: z.string().nullable(),
  expectedArrivalAt: IsoDateTime,
  expectedDepartureAt: IsoDateTime.nullable(),
  checkedInAt: IsoDateTime.nullable(),
  checkedOutAt: IsoDateTime.nullable(),
  notes: z.string().nullable(),
  visitor: z.object({ id: z.uuid(), fullName: z.string(), phone: z.string(), company: z.string().nullable() }),
  property: z.object({ id: z.uuid(), name: z.string(), code: z.string() }),
  unit: z.object({ id: z.uuid(), label: z.string() }),
  host: z.object({ id: z.uuid(), fullName: z.string() }).nullable(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Visit = z.infer<typeof VisitSchema>;

/**
 * Pre-register a visit.
 * - Give EITHER `visitorId` (an existing person; admin/guard) OR `visitor` (new person details).
 * - Residents: unit and host are always their own; they must use `visitor`.
 * - Admin/guard: `unitId` is required; `hostUserId` optionally names a resident of that unit.
 */
export const CreateVisitRequestSchema = z
  .object({
    visitorId: z.uuid().optional(),
    visitor: CreateVisitorRequestSchema.optional(),
    unitId: z.uuid().optional(),
    hostUserId: z.uuid().optional(),
    purpose: nonEmpty(200),
    vehiclePlate: VehiclePlateSchema.optional(),
    expectedArrivalAt: IsoDateTime,
    expectedDepartureAt: IsoDateTime.optional(),
    notes: nonEmpty(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (Boolean(v.visitorId) === Boolean(v.visitor)) {
      ctx.addIssue({ code: 'custom', path: ['visitor'], message: 'Give either visitorId or visitor details (not both)' });
    }
    if (v.expectedDepartureAt && Date.parse(v.expectedDepartureAt) <= Date.parse(v.expectedArrivalAt)) {
      ctx.addIssue({ code: 'custom', path: ['expectedDepartureAt'], message: 'Departure must be after arrival' });
    }
  });
export type CreateVisitRequest = z.infer<typeof CreateVisitRequestSchema>;

/** Only while the visit is still EXPECTED. */
export const UpdateVisitRequestSchema = z
  .object({
    purpose: nonEmpty(200).optional(),
    vehiclePlate: VehiclePlateSchema.nullable().optional(),
    expectedArrivalAt: IsoDateTime.optional(),
    expectedDepartureAt: IsoDateTime.nullable().optional(),
    notes: nonEmpty(500).nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: 'Provide at least one field to update',
  });
export type UpdateVisitRequest = z.infer<typeof UpdateVisitRequestSchema>;

export const CancelVisitRequestSchema = z.object({
  reason: nonEmpty(300).optional(),
});
export type CancelVisitRequest = z.infer<typeof CancelVisitRequestSchema>;

export const ListVisitsQuerySchema = PaginationQuerySchema.extend({
  status: VisitStatusSchema.optional(),
  propertyId: z.uuid().optional(),
  hostUserId: z.uuid().optional(),
  /** Expected arrival at or after this instant. */
  from: IsoDateTime.optional(),
  /** Expected arrival before this instant. */
  to: IsoDateTime.optional(),
  /** Visitor name or phone, or vehicle plate. */
  search: SearchSchema,
  sort: sortSchema(['expectedArrivalAt', 'createdAt', 'checkedInAt'], 'expectedArrivalAt:desc'),
});
export type ListVisitsQuery = z.infer<typeof ListVisitsQuerySchema>;

export const ListActiveVisitsQuerySchema = PaginationQuerySchema.extend({
  propertyId: z.uuid().optional(),
  search: SearchSchema,
});
export type ListActiveVisitsQuery = z.infer<typeof ListActiveVisitsQuerySchema>;
