// Adds SecureGate's own properties to Express's Request type.
// (`req.id` and `req.log` are added by pino-http's own type declarations.)
import type { Actor } from '../lib/context.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by `authenticate` for logged-in requests. */
      actor?: Actor;
      /** Parsed, validated input set by `validate()`. Read it with `input(req, part, Schema)`. */
      validated?: { body?: unknown; query?: unknown; params?: unknown };
    }
  }
}

export {};
