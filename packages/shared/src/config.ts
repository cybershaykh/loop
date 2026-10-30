import { z } from 'zod';
import { AutonomyMode } from './verdict.js';

/**
 * Environment configuration (PRD 4.13). Parsed once at process start so a
 * misconfigured deployment fails loudly on boot rather than halfway through a
 * dispute decision.
 *
 * Secrets are only ever read from the environment; nothing here is logged.
 */
const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  // PayPal (sandbox only — PAYPAL_ENV is pinned)
  PAYPAL_CLIENT_ID: z.string().min(1),
  PAYPAL_CLIENT_SECRET: z.string().min(1),
  PAYPAL_ENV: z.literal('sandbox').default('sandbox'),
  PAYPAL_WEBHOOK_ID: z.string().min(1),

  // LLM
  ANTHROPIC_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().default('claude-sonnet-4-5'),

  // Elastic
  ELASTIC_URL: z.string().url(),
  ELASTIC_API_KEY: z.string().min(1),
  ELASTIC_INDEX_CATALOG: z.string().default('loop-catalog'),
  ELASTIC_INDEX_CASES: z.string().default('loop-cases'),

  // Database
  DATABASE_URL: z.string().min(1),
  APP_ENC_KEY: z.string().min(32),
  SESSION_SIGNING_KEY: z.string().min(32),

  // Policy (demo defaults, NOT production recommendations — PRD 4.9)
  AUTONOMY: AutonomyMode.default('shadow'),
  AUTO_CAP_CENTS: z.coerce.number().int().nonnegative().default(25_000),
  MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.85),
  SIM_TIME_SCALE: z.coerce.number().int().positive().default(3_600),

  // Public URLs
  PUBLIC_API_URL: z.string().url(),
  PUBLIC_STOREFRONT_URL: z.string().url(),
  CONSOLE_BASIC_AUTH_USER: z.string().min(1),
  CONSOLE_BASIC_AUTH_PASS: z.string().min(1),
});
export type Env = z.infer<typeof Env>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    const missing = parsed.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${missing}`);
  }
  return parsed.data;
}
