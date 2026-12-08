/**
 * Application logger (pino): one JSON object per line on stdout.
 *
 * Docker and PM2 collect stdout, so the app never manages log files. In development the
 * output is piped through pino-pretty for readability.
 */
import { pino } from 'pino';
import { env } from '../config/env.js';

/**
 * Never log credentials. These paths are replaced with "[REDACTED]" before a line is written.
 * `*.x` means "property x one level down in any logged object".
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.refreshToken',
  '*.accessToken',
  '*.token',
  '*.payload',
];

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: 'securegate-api' },
  redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
  ...(env.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino-pretty',
          options: { translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname,service' },
        },
      }
    : {}),
});
