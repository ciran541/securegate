/**
 * Offset pagination helpers: `?page=2&pageSize=20` → `skip: 20, take: 20`.
 */
import type { PageMeta, PaginationQuery } from '@securegate/shared';

export function pageArgs({ page, pageSize }: PaginationQuery): { skip: number; take: number } {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function pageMeta({ page, pageSize }: PaginationQuery, total: number): PageMeta {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}
