import { describe, expect, it } from 'vitest';
import { EmailSchema, PaginationQuerySchema, TimeZoneSchema, sortSchema } from './common.js';

describe('EmailSchema', () => {
  it('trims and lower-cases before validating', () => {
    expect(EmailSchema.parse('  Ali@Example.TEST ')).toBe('ali@example.test');
  });
  it('rejects a non-email', () => {
    expect(EmailSchema.safeParse('not-an-email').success).toBe(false);
  });
});

describe('PaginationQuerySchema', () => {
  it('applies defaults and coerces query-string numbers', () => {
    expect(PaginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(PaginationQuerySchema.parse({ page: '3', pageSize: '50' })).toEqual({ page: 3, pageSize: 50 });
  });
  it('caps pageSize at 100', () => {
    expect(PaginationQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});

describe('sortSchema', () => {
  const sort = sortSchema(['createdAt', 'name'], 'createdAt:desc');
  it('defaults when absent', () => {
    expect(sort.parse(undefined)).toEqual({ field: 'createdAt', direction: 'desc' });
  });
  it('parses an allowed field', () => {
    expect(sort.parse('name:asc')).toEqual({ field: 'name', direction: 'asc' });
  });
  it('rejects a field outside the whitelist', () => {
    expect(sort.safeParse('passwordHash:asc').success).toBe(false);
  });
});

describe('TimeZoneSchema', () => {
  it('accepts IANA names and rejects junk', () => {
    expect(TimeZoneSchema.safeParse('Asia/Kuala_Lumpur').success).toBe(true);
    expect(TimeZoneSchema.safeParse('Mars/Olympus').success).toBe(false);
  });
});
