/**
 * Environment variables, validated once at startup.
 *
 * Every setting the API needs is declared here with its type, default and rules. If anything
 * is missing or invalid the process prints what is wrong (never the secret values) and exits
 * before it opens a port. Fail fast > fail at 3 a.m. on the first login.
 */
import { z } from 'zod';

/** "15m" → 900. Supports s, m, h. */
function durationToSeconds(value: string): number {
  const match = /^(\d+)([smh])$/.exec(value);
  if (!match) throw new Error(`Invalid duration: ${value}`);
  const amount = Number(match[1]);
  const unit = match[2] as 's' | 'm' | 'h';
  return amount * { s: 1, m: 60, h: 3600 }[unit];
}

const secret = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .min(32, { error: `${name} must be at least 32 characters (generate one with openssl rand -base64 48)` })
    .refine((v) => !v.startsWith('replace-with'), {
      error: `${name} still has the placeholder value from .env.example`,
    });

const intInRange = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    API_PORT: intInRange(1, 65535, 4000),
    DATABASE_URL: z
      .string({ error: 'DATABASE_URL is required' })
      .regex(/^postgres(ql)?:\/\/.+/, { error: 'DATABASE_URL must start with postgresql://' }),

    JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET'),
    JWT_ACCESS_TTL: z
      .string()
      .regex(/^\d+[smh]$/, { error: 'Use a number followed by s, m or h, e.g. 15m' })
      .default('15m')
      .transform(durationToSeconds),
    JWT_ISSUER: z.string().min(1).default('securegate-api'),
    JWT_AUDIENCE: z.string().min(1).default('securegate-clients'),
    REFRESH_TOKEN_TTL_DAYS: intInRange(1, 90, 7),

    PASS_SIGNING_SECRET: secret('PASS_SIGNING_SECRET'),

    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url({ error: 'CORS_ORIGINS must be a comma-separated list of URLs' }))),
    COOKIE_SECURE: z.stringbool().default(false),
    TRUST_PROXY_HOPS: intInRange(0, 5, 0),

    RATE_LIMIT_LOGIN_PER_MINUTE: intInRange(1, 10_000, 5),
    RATE_LIMIT_REFRESH_PER_MINUTE: intInRange(1, 10_000, 30),
    RATE_LIMIT_GLOBAL_PER_MINUTE: intInRange(1, 100_000, 300),

    // Gate simulation (used from Phase 5)
    GATE_OPENING_MS: intInRange(0, 60_000, 2000),
    GATE_OPEN_HOLD_MS: intInRange(0, 600_000, 8000),
    GATE_CLOSING_MS: intInRange(0, 60_000, 2000),
    GATE_FAULT_RATE: z.coerce.number().min(0).max(1).default(0),
  })
  .superRefine((env, ctx) => {
    if (env.JWT_ACCESS_SECRET === env.PASS_SIGNING_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['PASS_SIGNING_SECRET'],
        message: 'Must be different from JWT_ACCESS_SECRET (one leaked key must not unlock both)',
      });
    }
    if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'Must be true in production (cookies over HTTPS only)',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** Parse an environment object. Returns readable problems instead of throwing. */
export function parseEnv(
  source: Record<string, string | undefined>,
): { ok: true; env: Env } | { ok: false; problems: string[] } {
  // Treat empty strings as "not set" so `FOO=` in .env falls back to the default.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const result = EnvSchema.safeParse(cleaned);
  if (result.success) return { ok: true, env: result.data };
  return {
    ok: false,
    problems: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

function loadEnvOrExit(): Env {
  const result = parseEnv(process.env);
  if (result.ok) return result.env;
  // console.error, not the logger: the logger itself is configured from env.
  console.error(
    [
      '',
      'SecureGate API: invalid environment configuration. Fix these in .env (repo root) or your shell:',
      ...result.problems.map((p) => `  - ${p}`),
      '',
    ].join('\n'),
  );
  process.exit(1);
}

/** The validated configuration. Import this instead of reading process.env anywhere else. */
export const env: Env = loadEnvOrExit();
