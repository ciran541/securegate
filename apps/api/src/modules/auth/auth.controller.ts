/**
 * HTTP in/out for auth. Reads validated input, calls the service, shapes the response.
 *
 * Where the refresh token travels depends on the client:
 *   web    → Set-Cookie (HttpOnly; SameSite=Strict; Path=/api/v1/auth). Never in the JSON body,
 *            so page JavaScript (and therefore an XSS attack) can never read it.
 *   mobile → in the JSON body; the app stores it in Expo SecureStore.
 */
import type { Request, Response } from 'express';
import {
  ChangePasswordRequestSchema,
  ErrorCode,
  LoginRequestSchema,
  RefreshRequestSchema,
  type AuthTokensResponse,
} from '@securegate/shared';
import { env } from '../../config/env.js';
import { AppError, unauthenticated } from '../../lib/errors.js';
import { clientInfo, requestContext } from '../../lib/request-context.js';
import { requireActor } from '../../middleware/authorize.js';
import { input } from '../../middleware/validate.js';
import * as authService from './auth.service.js';

export const REFRESH_COOKIE = 'sg_refresh';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
/**
 * A harmless "a web session probably exists" marker for the Next.js app. The refresh cookie
 * is only sent to /api/v1/auth, so page requests (/dashboard…) can't see it; this one is sent
 * everywhere so apps/web/src/proxy.ts can redirect logged-out visitors to /login before
 * rendering. It holds no secret: the API never trusts it.
 */
export const SESSION_MARKER_COOKIE = 'sg_session';

function sendSession(res: Response, session: authService.IssuedSession): void {
  const body: AuthTokensResponse = {
    tokenType: 'Bearer',
    accessToken: session.accessToken,
    accessTokenExpiresAt: session.accessTokenExpiresAt.toISOString(),
    user: session.user,
  };
  if (session.client === 'web') {
    res.cookie(REFRESH_COOKIE, session.refreshToken, {
      httpOnly: true, // invisible to document.cookie
      secure: env.COOKIE_SECURE, // HTTPS only (true in production)
      sameSite: 'strict', // never sent on requests started by another site
      path: REFRESH_COOKIE_PATH, // only sent to /api/v1/auth/*, not to every API call
      expires: session.refreshTokenExpiresAt,
    });
    res.cookie(SESSION_MARKER_COOKIE, '1', {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'strict',
      path: '/',
      expires: session.refreshTokenExpiresAt,
    });
  } else {
    body.refreshToken = session.refreshToken;
  }
  // Token responses must never be cached by a browser or proxy.
  res.set('Cache-Control', 'no-store');
  res.json({ data: body });
}

function clearRefreshCookie(res: Response): void {
  const base = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict' } as const;
  res.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_COOKIE_PATH });
  res.clearCookie(SESSION_MARKER_COOKIE, { ...base, path: '/' });
}

export async function login(req: Request, res: Response) {
  const body = input(req, 'body', LoginRequestSchema);
  sendSession(res, await authService.login(body, clientInfo(req)));
}

export async function refresh(req: Request, res: Response) {
  const body = input(req, 'body', RefreshRequestSchema);
  const cookieToken: unknown = req.cookies?.[REFRESH_COOKIE];

  let token = body.refreshToken;
  if (!token && typeof cookieToken === 'string' && cookieToken) {
    // The cookie is sent by browsers automatically, so check the request really comes from
    // our own web app. SameSite=Strict already blocks other sites; this is a second lock.
    const origin = req.get('origin');
    if (origin && !env.CORS_ORIGINS.includes(origin)) {
      throw new AppError(403, ErrorCode.ORIGIN_NOT_ALLOWED, 'Requests from this origin are not allowed.');
    }
    token = cookieToken;
  }
  if (!token) throw unauthenticated('No refresh token provided.');

  try {
    sendSession(res, await authService.refresh(token, clientInfo(req)));
  } catch (err) {
    // A dead session should not leave a dead cookie behind in the browser.
    if (token === cookieToken) clearRefreshCookie(res);
    throw err;
  }
}

export async function logout(req: Request, res: Response) {
  await authService.logout(requestContext(req));
  clearRefreshCookie(res);
  res.status(204).end();
}

export async function logoutAll(req: Request, res: Response) {
  await authService.logoutAll(requestContext(req));
  clearRefreshCookie(res);
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  res.json({ data: await authService.me(requireActor(req)) });
}

export async function changePassword(req: Request, res: Response) {
  const body = input(req, 'body', ChangePasswordRequestSchema);
  await authService.changePassword(requestContext(req), body);
  res.status(204).end();
}
