import { DEFAULT_LIMITS, type PolicyLimits } from './types.js';

/** Limits with autonomy fully on, for tests that need a reachable executor. */
export function permitAllForTest(over: Partial<PolicyLimits> = {}): PolicyLimits {
  return { ...DEFAULT_LIMITS, autonomy: 'on', ...over };
}
