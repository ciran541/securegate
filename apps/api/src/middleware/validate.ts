/**
 * Request validation with Zod.
 *
 *   router.post('/users', validate({ body: CreateUserRequestSchema }), controller.create)
 *
 * Invalid input never reaches a controller: the client gets 400 VALIDATION_ERROR with one
 * entry per problem in `details`. Valid input is stored (parsed, with defaults applied and
 * strings trimmed) on `req.validated`, and controllers read it with `input()`.
 */
import type { Request, RequestHandler } from 'express';
import type { ValidationIssue } from '@securegate/shared';
import type { z } from 'zod';
import { validationError } from '../lib/errors.js';

type Part = 'params' | 'query' | 'body';
type Schemas = Partial<Record<Part, z.ZodType>>;

export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    const issues: ValidationIssue[] = [];
    const validated: NonNullable<Request['validated']> = {};

    for (const part of ['params', 'query', 'body'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      // Express 5 leaves req.body undefined when no JSON body was sent.
      const raw = part === 'body' ? (req.body ?? {}) : req[part];
      const result = schema.safeParse(raw);
      if (result.success) {
        validated[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          // Body fields are reported bare ("email"); others are prefixed ("query.pageSize").
          const segments = [...(part === 'body' ? [] : [part]), ...issue.path.map(String)];
          issues.push({ path: segments.join('.') || part, message: issue.message });
        }
      }
    }

    // Throwing inside middleware sends the error to the central error handler.
    if (issues.length > 0) throw validationError(issues);
    req.validated = validated;
    next();
  };
}

/**
 * Typed access to validated input:
 *   const body = input(req, 'body', CreateUserRequestSchema);   // type: CreateUserRequest
 * The schema argument is only used for its type: the route must have validated with it.
 */
export function input<S extends z.ZodType>(req: Request, part: Part, _schema: S): z.output<S> {
  if (!req.validated || !(part in req.validated)) {
    throw new Error(`input(): req.validated.${part} is missing. Did the route forget validate()?`);
  }
  return req.validated[part] as z.output<S>;
}
