/**
 * User management (ADMIN only).
 */
import { z } from 'zod';
import { RoleSchema } from '../enums.js';
import {
  EmailSchema,
  NewPasswordSchema,
  PaginationQuerySchema,
  PhoneSchema,
  QueryBooleanSchema,
  SearchSchema,
  nonEmpty,
  sortSchema,
} from './common.js';

export const UserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  role: RoleSchema,
  isActive: z.boolean(),
  unitId: z.uuid().nullable(),
  /** Guards only: the properties they work at. Empty for other roles. */
  propertyIds: z.array(z.uuid()),
  lastLoginAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type User = z.infer<typeof UserSchema>;

export const CreateUserRequestSchema = z
  .object({
    email: EmailSchema,
    password: NewPasswordSchema,
    fullName: nonEmpty(120),
    phone: PhoneSchema.optional(),
    role: RoleSchema,
    /** Required for RESIDENT, not allowed for other roles. */
    unitId: z.uuid().optional(),
    /** Optional for GUARD (can also be set later), not allowed for other roles. */
    propertyIds: z.array(z.uuid()).max(50).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.role === 'RESIDENT' && !v.unitId) {
      ctx.addIssue({ code: 'custom', path: ['unitId'], message: 'A resident must belong to a unit' });
    }
    if (v.role !== 'RESIDENT' && v.unitId) {
      ctx.addIssue({ code: 'custom', path: ['unitId'], message: 'Only residents belong to a unit' });
    }
    if (v.role !== 'GUARD' && v.propertyIds?.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['propertyIds'],
        message: 'Only guards are assigned to properties',
      });
    }
  });
export type CreateUserRequest = z.infer<typeof CreateUserRequestSchema>;

/**
 * Partial update. Rules that depend on the user's CURRENT role/unit (e.g. "a resident must
 * keep a unit") are checked in the service, because the schema only sees the request.
 */
export const UpdateUserRequestSchema = z
  .object({
    fullName: nonEmpty(120).optional(),
    phone: PhoneSchema.nullable().optional(),
    role: RoleSchema.optional(),
    unitId: z.uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: 'Provide at least one field to update',
  });
export type UpdateUserRequest = z.infer<typeof UpdateUserRequestSchema>;

export const PropertyAssignmentsRequestSchema = z.object({
  propertyIds: z
    .array(z.uuid())
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, { error: 'Duplicate property id' }),
});
export type PropertyAssignmentsRequest = z.infer<typeof PropertyAssignmentsRequestSchema>;

export const ListUsersQuerySchema = PaginationQuerySchema.extend({
  role: RoleSchema.optional(),
  isActive: QueryBooleanSchema.optional(),
  search: SearchSchema,
  /** Guards assigned to, or residents living in, this property. */
  propertyId: z.uuid().optional(),
  sort: sortSchema(['createdAt', 'fullName', 'email'], 'createdAt:desc'),
});
export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>;
