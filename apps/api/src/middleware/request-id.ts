/**
 * Gives every request an ID that appears in the response header, every log line and every
 * error body. If Nginx (or a client) already sent `X-Request-Id`, we keep it so one ID
 * follows the request across hops.
 */
import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/;

export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get('x-request-id');
  const id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
};
