/**
 * Auth request and response shapes (see docs/04-rest-api-and-authentication.md).
 */
import { z } from 'zod';
import { ClientTypeSchema, RoleSchema } from '../enums.js';
import { EmailSchema, NewPasswordSchema } from './common.js';

export const LoginRequestSchema = z.object({
  email: EmailSchema,
  // Not NewPasswordSchema: login must not reveal the password policy, it just checks.
  password: z.string().min(1, { error: 'Required' }).max(128),
  /** `web` → refresh token in an HttpOnly cookie. `mobile` → refresh token in the JSON body. */
  client: ClientTypeSchema,
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/** Mobile sends the refresh token in the body. Web sends nothing: the cookie carries it. */
export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(1).max(200).optional(),
});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, { error: 'Required' }).max(128),
    newPassword: NewPasswordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    error: 'New password must be different from the current password',
    path: ['newPassword'],
  });
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** The logged-in user as returned by login, refresh and GET /auth/me. */
export const AuthUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  role: RoleSchema,
  unit: z
    .object({ id: z.uuid(), label: z.string(), propertyId: z.uuid() })
    .nullable(),
  /** ADMIN: empty (= all). GUARD: assigned properties. RESIDENT: the unit's property. */
  properties: z.array(z.object({ id: z.uuid(), name: z.string(), code: z.string() })),
  lastLoginAt: z.iso.datetime({ offset: true }).nullable(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const AuthTokensResponseSchema = z.object({
  tokenType: z.literal('Bearer'),
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime({ offset: true }),
  /** Only present for `client: "mobile"`. Web clients receive it as an HttpOnly cookie instead. */
  refreshToken: z.string().optional(),
  user: AuthUserSchema,
});
export type AuthTokensResponse = z.infer<typeof AuthTokensResponseSchema>;
