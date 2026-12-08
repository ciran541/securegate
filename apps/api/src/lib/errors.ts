/**
 * Errors with an HTTP status and a stable error code.
 *
 * Services throw these; the central error handler (middleware/error-handler.ts) turns them
 * into `{ error: { code, message, details?, requestId } }`. Services never touch `res`.
 */
import { ErrorCode, type ValidationIssue } from '@securegate/shared';

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const validationError = (details: ValidationIssue[]) =>
  new AppError(400, ErrorCode.VALIDATION_ERROR, 'The request is invalid.', details);

export const unauthenticated = (message = 'Authentication is required.') =>
  new AppError(401, ErrorCode.UNAUTHENTICATED, message);

export const forbidden = (message = 'You do not have permission to do this.') =>
  new AppError(403, ErrorCode.FORBIDDEN, message);

/**
 * 404, used both for "does not exist" and "exists but is outside your scope", so a guard
 * cannot discover records at properties they do not work at.
 */
export const notFound = (what = 'Resource') => new AppError(404, ErrorCode.NOT_FOUND, `${what} not found.`);

export const conflict = (message: string, code: ErrorCode = ErrorCode.CONFLICT) =>
  new AppError(409, code, message);

/** 422: the request is well-formed but a business rule refuses it. */
export const businessRule = (
  message: string,
  code: ErrorCode = ErrorCode.BUSINESS_RULE_VIOLATION,
  details?: unknown,
) => new AppError(422, code, message, details);
