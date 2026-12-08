/**
 * Builds the Express application. No `listen()` here: server.ts starts it, and the tests
 * import createApp() directly and send requests to it in memory with Supertest.
 *
 * Order matters. Each request passes through these layers top to bottom:
 *   request id → request log → security headers → CORS → JSON body → cookies →
 *   global rate limit → routes → 404 → error handler
 */
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { globalRateLimit } from './middleware/rate-limit.js';
import { requestId } from './middleware/request-id.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { checkpointsRoutes } from './modules/checkpoints/checkpoints.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { propertiesRoutes } from './modules/properties/properties.routes.js';
import { unitsRoutes } from './modules/units/units.routes.js';
import { usersRoutes } from './modules/users/users.routes.js';
import { visitorsRoutes } from './modules/visitors/visitors.routes.js';
import { visitsRoutes } from './modules/visits/visits.routes.js';
import { buildOpenApiDocument } from './openapi/document.js';

export interface AppOptions {
  /** Requests per minute. Defaults come from env; tests override them. */
  rateLimits?: Partial<{ globalPerMinute: number; loginPerMinute: number; refreshPerMinute: number }>;
}

export function createApp(options: AppOptions = {}): Express {
  const limits = {
    globalPerMinute: env.RATE_LIMIT_GLOBAL_PER_MINUTE,
    loginPerMinute: env.RATE_LIMIT_LOGIN_PER_MINUTE,
    refreshPerMinute: env.RATE_LIMIT_REFRESH_PER_MINUTE,
    ...options.rateLimits,
  };

  const app = express();

  // Behind Nginx, req.ip must come from X-Forwarded-For, but only trust as many proxies as
  // we really have, otherwise any client could fake its IP (and dodge rate limits).
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id, // reuse the id from requestId middleware
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGINS, // explicit allowlist; anything else gets no CORS headers
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = Router();
  api.use(globalRateLimit(limits.globalPerMinute));
  api.use(healthRoutes());
  api.use(authRoutes({ loginPerMinute: limits.loginPerMinute, refreshPerMinute: limits.refreshPerMinute }));
  api.use(usersRoutes());
  api.use(propertiesRoutes());
  api.use(unitsRoutes());
  api.use(checkpointsRoutes());
  api.use(visitorsRoutes());
  api.use(visitsRoutes());

  const openApiDocument = buildOpenApiDocument();
  api.get('/openapi.json', (_req, res) => {
    res.json(openApiDocument);
  });

  app.use('/api/v1', api);

  if (env.NODE_ENV !== 'production') {
    // Swagger UI loads its own scripts/styles; helmet's default CSP is relaxed for this page only.
    app.use(
      '/api/docs',
      helmet({
        contentSecurityPolicy: {
          directives: {
            'script-src': ["'self'"],
            'style-src': ["'self'", "'unsafe-inline'"],
            'img-src': ["'self'", 'data:'],
            // The dev server speaks plain http; don't make the browser fetch the page's assets over https.
            'upgrade-insecure-requests': null,
          },
        },
      }),
      swaggerUi.serve,
      swaggerUi.setup(openApiDocument, { customSiteTitle: 'SecureGate API docs' }),
    );
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
