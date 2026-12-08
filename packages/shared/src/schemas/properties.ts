/**
 * Properties, units and checkpoints.
 */
import { z } from 'zod';
import { CheckpointTypeSchema, GateStateSchema, PropertyTypeSchema } from '../enums.js';
import {
  PaginationQuerySchema,
  QueryBooleanSchema,
  SearchSchema,
  TimeZoneSchema,
  nonEmpty,
  sortSchema,
} from './common.js';

// ---- Properties -------------------------------------------------------------

export const PropertySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  code: z.string(),
  type: PropertyTypeSchema,
  address: z.string(),
  timezone: z.string(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type Property = z.infer<typeof PropertySchema>;

/** Short, upper-case property code such as `HBT`. Shown on screens and in seed emails. */
export const PropertyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,10}$/, { error: '2–10 letters or digits, e.g. HBT' });

export const CreatePropertyRequestSchema = z.object({
  name: nonEmpty(120),
  code: PropertyCodeSchema,
  type: PropertyTypeSchema,
  address: nonEmpty(300),
  timezone: TimeZoneSchema,
});
export type CreatePropertyRequest = z.infer<typeof CreatePropertyRequestSchema>;

export const UpdatePropertyRequestSchema = z
  .object({
    name: nonEmpty(120).optional(),
    code: PropertyCodeSchema.optional(),
    type: PropertyTypeSchema.optional(),
    address: nonEmpty(300).optional(),
    timezone: TimeZoneSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: 'Provide at least one field to update',
  });
export type UpdatePropertyRequest = z.infer<typeof UpdatePropertyRequestSchema>;

export const ListPropertiesQuerySchema = PaginationQuerySchema.extend({
  search: SearchSchema,
  type: PropertyTypeSchema.optional(),
  isActive: QueryBooleanSchema.optional(),
  sort: sortSchema(['name', 'code', 'createdAt'], 'name:asc'),
});
export type ListPropertiesQuery = z.infer<typeof ListPropertiesQuerySchema>;

/** `/properties/:propertyId/...` */
export const PropertyIdParamsSchema = z.object({
  propertyId: z.uuid({ error: 'Must be a valid UUID' }),
});
export type PropertyIdParams = z.infer<typeof PropertyIdParamsSchema>;

// ---- Units --------------------------------------------------------------------

export const UnitSchema = z.object({
  id: z.uuid(),
  propertyId: z.uuid(),
  label: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type Unit = z.infer<typeof UnitSchema>;

export const CreateUnitRequestSchema = z.object({
  label: nonEmpty(80),
});
export type CreateUnitRequest = z.infer<typeof CreateUnitRequestSchema>;

export const UpdateUnitRequestSchema = z.object({
  label: nonEmpty(80),
});
export type UpdateUnitRequest = z.infer<typeof UpdateUnitRequestSchema>;

export const ListUnitsQuerySchema = PaginationQuerySchema.extend({
  search: SearchSchema,
  sort: sortSchema(['label', 'createdAt'], 'label:asc'),
});
export type ListUnitsQuery = z.infer<typeof ListUnitsQuerySchema>;

// ---- Checkpoints --------------------------------------------------------------

export const CheckpointSchema = z.object({
  id: z.uuid(),
  propertyId: z.uuid(),
  name: z.string(),
  type: CheckpointTypeSchema,
  hasGate: z.boolean(),
  gateState: GateStateSchema,
  gateStateChangedAt: z.iso.datetime({ offset: true }),
  gateVersion: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type Checkpoint = z.infer<typeof CheckpointSchema>;

export const CreateCheckpointRequestSchema = z.object({
  name: nonEmpty(80),
  type: CheckpointTypeSchema,
  /** Defaults to true, except for LOBBY_DESK (a desk usually has no barrier). */
  hasGate: z.boolean().optional(),
});
export type CreateCheckpointRequest = z.infer<typeof CreateCheckpointRequestSchema>;

export const UpdateCheckpointRequestSchema = z
  .object({
    name: nonEmpty(80).optional(),
    type: CheckpointTypeSchema.optional(),
    hasGate: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: 'Provide at least one field to update',
  });
export type UpdateCheckpointRequest = z.infer<typeof UpdateCheckpointRequestSchema>;

export const ListCheckpointsQuerySchema = PaginationQuerySchema.extend({
  isActive: QueryBooleanSchema.optional(),
  sort: sortSchema(['name', 'createdAt'], 'name:asc'),
});
export type ListCheckpointsQuery = z.infer<typeof ListCheckpointsQuerySchema>;
