/**
 * /api/v1/auth/*: who may call what, and with which middleware, at a glance.
 */
import { Router } from 'express';
import {
  ChangePasswordRequestSchema,
  LoginRequestSchema,
  RefreshRequestSchema,
} from '@securegate/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { loginRateLimit, refreshRateLimit } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import * as auth from './auth.controller.js';

export interface AuthRouteLimits {
  loginPerMinute: number;
  refreshPerMinute: number;
}

export function authRoutes(limits: AuthRouteLimits): Router {
  const router = Router();

  // Public (no access token needed), rate-limited
  router.post('/auth/login', loginRateLimit(limits.loginPerMinute), validate({ body: LoginRequestSchema }), auth.login);
  router.post('/auth/refresh', refreshRateLimit(limits.refreshPerMinute), validate({ body: RefreshRequestSchema }), auth.refresh);

  // Any logged-in role
  router.post('/auth/logout', authenticate, auth.logout);
  router.post('/auth/logout-all', authenticate, auth.logoutAll);
  router.get('/auth/me', authenticate, auth.me);
  router.post('/auth/change-password', authenticate, validate({ body: ChangePasswordRequestSchema }), auth.changePassword);

  return router;
}
