/**
 * Building blocks reused by the request schemas of every module.
 */
import { z } from 'zod';

/** `:id` route parameter. */
export const IdParamsSchema = z.object({
  id: z.uuid({ error: 'Must be a valid UUID' }),
});
export type IdParams = z.infer<typeof IdParamsSchema>;

/** E-mail addresses are trimmed and lower-cased before validation, so `Ali@Example.COM ` == `ali@example.com`. */
export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: 'Invalid email address' }));

/**
 * New passwords: length is what matters most (NIST SP 800-63B). The upper limit stops
 * someone from sending megabytes of "password" to make hashing slow.
 */
export const NewPasswordSchema = z
  .string()
  .min(10, { error: 'Password must be at least 10 characters' })
  .max(128, { error: 'Password must be at most 128 characters' });

/** Loose phone format: digits, spaces, brackets, dashes, optional leading +. */
export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{6,24}$/, { error: 'Invalid phone number' });

/** A required, trimmed, non-empty string with a maximum length. */
export const nonEmpty = (max: number) => z.string().trim().min(1, { error: 'Required' }).max(max);

/** An IANA time zone name such as `Asia/Kuala_Lumpur` or `UTC`. */
export const TimeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(
    (tz) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    },
    { error: 'Unknown IANA time zone (example: Asia/Kuala_Lumpur)' },
  );

/** Query-string booleans arrive as text: accepts true/false, 1/0, yes/no. */
export const QueryBooleanSchema = z.stringbool();

/** `?search=` text, trimmed. Empty strings are treated as "no search". */
export const SearchSchema = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((s) => (s ? s : undefined));

/** `?page=1&pageSize=20` (pageSize max 100). */
export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export type SortDirection = 'asc' | 'desc';
export interface SortSpec<F extends string> {
  field: F;
  direction: SortDirection;
}

/**
 * `?sort=field:direction`, restricted to a whitelist of fields per endpoint, so a caller
 * can never sort by an arbitrary (possibly unindexed or sensitive) column.
 *
 *   sortSchema(['createdAt', 'fullName'], 'createdAt:desc')
 *   "fullName:asc"  →  { field: 'fullName', direction: 'asc' }
 */
export function sortSchema<const F extends readonly [string, ...string[]]>(
  fields: F,
  defaultSort: `${F[number]}:${SortDirection}`,
) {
  const allowed = new Set<string>(fields);
  return z
    .string()
    .regex(/^[A-Za-z]+:(asc|desc)$/, { error: 'Use the format field:asc or field:desc' })
    .refine((s) => allowed.has(s.split(':')[0] ?? ''), {
      error: `Sortable fields: ${fields.join(', ')}`,
    })
    .transform((s): SortSpec<F[number]> => {
      const [field, direction] = s.split(':') as [F[number], SortDirection];
      return { field, direction };
    })
    .prefault(defaultSort);
}

/** `meta` returned by every paginated list endpoint. */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Envelope of every successful response. */
export interface ApiResponse<T> {
  data: T;
  meta?: PageMeta;
}

export interface PagedResponse<T> {
  data: T[];
  meta: PageMeta;
}
