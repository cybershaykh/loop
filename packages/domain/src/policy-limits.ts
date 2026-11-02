/**
 * Where the policy limits come from, and the safe defaults.
 *
 * These were inline in `scripts/demo.ts`, and the API needed the same four
 * values. A second copy of "what is the cap" is a second answer to "was this
 * payment authorised", so the defaults and the environment override live here
 * and both callers read them.
 *
 * The defaults are the PRD's demo values (4.9/4.12), not production
 * recommendations. `shadow` is the important one: the gate decides and records,
 * and nothing is sent, until an operator deliberately turns autonomy on.
 */
import type { AutonomyMode } from '@loop/shared';
import type { DefenseLimits } from './defense.js';

export const DEFAULT_LIMITS: Readonly<DefenseLimits> = {
  autonomy: 'shadow',
  autoCapCents: 25_000,
  minConfidence: 0.85,
  killSwitch: false,
};

const AUTONOMY_MODES: readonly string[] = ['off', 'shadow', 'on'];

export interface LimitsSelection {
  readonly limits: DefenseLimits;
  /** Set when the environment asked for something we refused to honour. */
  readonly refusedOverride: string | null;
}

/**
 * Reads the `DEMO_*` overrides.
 *
 * Each override is clamped rather than trusted. A cap an environment variable
 * can raise is not a cap, and an unrecognised autonomy mode must not silently
 * become the most permissive one — so a bad value is refused and reported
 * rather than applied.
 */
export function limitsFromEnv(env: NodeJS.ProcessEnv): LimitsSelection {
  // Built mutably on purpose: `DefenseLimits` is readonly so no caller can
  // edit limits in flight, and the one place allowed to compose them is here.
  const limits: { -readonly [K in keyof DefenseLimits]: DefenseLimits[K] } = { ...DEFAULT_LIMITS };
  const refusals: string[] = [];

  const autonomy = env['DEMO_AUTONOMY'];
  if (autonomy !== undefined) {
    if (AUTONOMY_MODES.includes(autonomy)) {
      limits.autonomy = autonomy as AutonomyMode;
    } else {
      refusals.push(
        `DEMO_AUTONOMY=${autonomy} is not one of ${AUTONOMY_MODES.join('/')}; staying on ${limits.autonomy}`,
      );
    }
  }

  const cap = env['DEMO_AUTO_CAP_CENTS'];
  if (cap !== undefined) {
    const parsed = Number.parseInt(cap, 10);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      refusals.push(`DEMO_AUTO_CAP_CENTS=${cap} is not a positive integer; keeping ${limits.autoCapCents}`);
    } else if (parsed > DEFAULT_LIMITS.autoCapCents) {
      refusals.push(
        `DEMO_AUTO_CAP_CENTS=${cap} is above the built-in cap of ${DEFAULT_LIMITS.autoCapCents}; keeping ${DEFAULT_LIMITS.autoCapCents}`,
      );
    } else {
      limits.autoCapCents = parsed;
    }
  }

  const min = env['DEMO_MIN_CONFIDENCE'];
  if (min !== undefined) {
    const parsed = Number(min);
    if (!Number.isFinite(parsed) || parsed < DEFAULT_LIMITS.minConfidence || parsed > 1) {
      refusals.push(
        `DEMO_MIN_CONFIDENCE=${min} is below the built-in floor of ${DEFAULT_LIMITS.minConfidence}; keeping ${DEFAULT_LIMITS.minConfidence}`,
      );
    } else {
      limits.minConfidence = parsed;
    }
  }

  if (env['DEMO_KILL_SWITCH'] === '1' || env['LOOP_KILL_SWITCH'] === '1') limits.killSwitch = true;

  return { limits, refusedOverride: refusals.length > 0 ? refusals.join('; ') : null };
}
