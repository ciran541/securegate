/**
 * Process entry point: load config, start listening, shut down gracefully.
 *
 *   [Windows PowerShell]  pnpm --filter @securegate/api dev     (development, auto-restart)
 *   [Container / VPS]     node dist/server.js                     (production, after build)
 */
import './config/load-dotenv.js'; // must be first: fills process.env before env.ts validates it
import { env } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const app = createApp();
const server = app.listen(env.API_PORT, () => {
  logger.info(
    { port: env.API_PORT, env: env.NODE_ENV },
    `SecureGate API listening on http://localhost:${env.API_PORT}/api/v1  (docs: /api/docs)`,
  );
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    logger.fatal(`Port ${env.API_PORT} is already in use. Is another API instance running?`);
  } else {
    logger.fatal({ err }, 'HTTP server error');
  }
  process.exit(1);
});

/**
 * `docker stop`, `pm2 reload` and Ctrl+C ask the process to stop (SIGTERM / SIGINT).
 * We stop accepting new connections, let in-flight requests finish, close the database
 * pool, then exit. If that takes too long, exit anyway.
 */
let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down…');

  const forceExit = setTimeout(() => {
    logger.error('Shutdown timed out; exiting forcefully');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  server.close(async (err) => {
    await prisma.$disconnect().catch(() => undefined);
    logger.info('Shutdown complete');
    process.exit(err ? 1 : 0);
  });
  server.closeIdleConnections(); // keep-alive sockets with no request in flight
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection');
  process.exit(1);
});
