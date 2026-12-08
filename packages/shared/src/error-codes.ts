/**
 * Error codes returned by the API in `{ error: { code, message, details?, requestId } }`.
 *
 * Clients branch on `code`, never on `message`. Messages are for humans and may change.
 * Codes for later phases (passes, gates, incidents) are listed now so every client sees the
 * full vocabulary from day one.
 */
export const ErrorCode = {
  // 400
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  // 401
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  REFRESH_TOKEN_REUSED: 'REFRESH_TOKEN_REUSED',
  // 403
  FORBIDDEN: 'FORBIDDEN',
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  // 404
  NOT_FOUND: 'NOT_FOUND',
  // 409
  CONFLICT: 'CONFLICT',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  VISIT_ALREADY_CHECKED_IN: 'VISIT_ALREADY_CHECKED_IN',
  VISIT_NOT_CHECKED_IN: 'VISIT_NOT_CHECKED_IN',
  DUPLICATE_ACTIVE_VISIT: 'DUPLICATE_ACTIVE_VISIT',
  GATE_ALREADY_OPEN: 'GATE_ALREADY_OPEN',
  GATE_BUSY: 'GATE_BUSY',
  GATE_IN_ERROR: 'GATE_IN_ERROR',
  /** The record is not in the status this action needs (e.g. editing a visit that is no longer EXPECTED). */
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  // 413
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  // 422
  BUSINESS_RULE_VIOLATION: 'BUSINESS_RULE_VIOLATION',
  WRONG_PASSWORD: 'WRONG_PASSWORD',
  SELF_MODIFICATION_NOT_ALLOWED: 'SELF_MODIFICATION_NOT_ALLOWED',
  PASS_EXPIRED: 'PASS_EXPIRED',
  PASS_REVOKED: 'PASS_REVOKED',
  PASS_NOT_YET_VALID: 'PASS_NOT_YET_VALID',
  VISITOR_BLOCKED: 'VISITOR_BLOCKED',
  GATE_NOT_PRESENT: 'GATE_NOT_PRESENT',
  // 429
  RATE_LIMITED: 'RATE_LIMITED',
  // 500 / 503
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** One field-level problem inside a VALIDATION_ERROR's `details`. */
export interface ValidationIssue {
  /** Dotted path, e.g. `email` or `propertyIds.0`. Prefixed with `query.`/`params.` outside the body. */
  path: string;
  message: string;
}

/** The body of every error response. */
export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId: string;
  };
}
