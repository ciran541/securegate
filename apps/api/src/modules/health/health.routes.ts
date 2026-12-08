/**
 * Health checks (no authentication).
 *
 *   /health/live   "Is the process running?"  No database. A failure means: restart it.
 *   /health/ready  "Can it serve requests?"   Runs SELECT 1. A failure means: don't send
 *                  traffic yet / the deploy is not healthy. The process may be fine and
 *                  the database down, so restarting the API would not help.
 */
import { Router } from 'express';
import { ErrorCode } from '@securegate/shared';
import { prisma } from '../../lib/prisma.js';
import { sendError } from '../../middleware/error-handler.js';

const DB_CHECK_TIMEOUT_MS = 2_000;

export function healthRoutes(): Router {
  const router = Router();

  router.get('/health/live', (_req, res) => {
    res.json({ data: { status: 'ok', uptimeSeconds: Math.round(process.uptime()) } });
  });

  router.get('/health/ready', async (req, res) => {
    try {
      await Promise.race([
        prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => setTimeout(() => reject(new Error('database check timed out')), DB_CHECK_TIMEOUT_MS).unref()),
      ]);
      res.json({ data: { status: 'ok', database: 'up' } });
    } catch (err) {
      req.log?.warn({ err }, 'Readiness check failed');
      sendError(req, res, 503, ErrorCode.SERVICE_UNAVAILABLE, 'The database is not reachable.');
    }
  });

  return router;
}
