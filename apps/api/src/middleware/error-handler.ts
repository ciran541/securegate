/**
 * The ONE place where errors become HTTP responses.
 *
 * Express 5 forwards both thrown errors and rejected promises from async handlers here, so
 * controllers need no try/catch. Every error body has the same shape:
 *   { error: { code, message, details?, requestId } }
 * Unexpected errors become a generic 500. Their details go to the log (find them by
 * requestId), never to the client.
 */
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import { ErrorCode, type ApiErrorBody } from '@securegate/shared';
import { AppError } from '../lib/errors.js';
import { Prisma } from '../lib/prisma.js';

export function sendError(
  req: Request,
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  details?: unknown,
): void {
  const body: ApiErrorBody = {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      requestId: String(req.id),
    },
  };
  res.status(status).json(body);
}

export const notFoundHandler: RequestHandler = (req, res) => {
  sendError(req, res, 404, ErrorCode.NOT_FOUND, `No route for ${req.method} ${req.path}.`);
};

/** Errors thrown by express.json() carry a `type` and an HTTP `status`. */
function isBodyParserError(err: unknown): err is { type: string; status: number } {
  return typeof err === 'object' && err !== null && 'type' in err && 'status' in err;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    // 4xx are normal client mistakes: log at a low level, without a stack trace.
    req.log?.debug({ code: err.code }, err.message);
    return sendError(req, res, err.status, err.code, err.message, err.details);
  }

  if (isBodyParserError(err)) {
    if (err.type === 'entity.parse.failed') {
      return sendError(req, res, 400, ErrorCode.VALIDATION_ERROR, 'The request body is not valid JSON.');
    }
    if (err.type === 'entity.too.large') {
      return sendError(req, res, 413, ErrorCode.PAYLOAD_TOO_LARGE, 'The request body is too large.');
    }
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // Safety nets for races the services did not anticipate.
    if (err.code === 'P2002') {
      return sendError(req, res, 409, ErrorCode.CONFLICT, 'A record with these values already exists.');
    }
    if (err.code === 'P2025') {
      return sendError(req, res, 404, ErrorCode.NOT_FOUND, 'Resource not found.');
    }
  }

  req.log?.error({ err }, 'Unhandled error');
  return sendError(
    req,
    res,
    500,
    ErrorCode.INTERNAL_ERROR,
    'Something went wrong on our side. Quote the request ID if you report this.',
  );
};
