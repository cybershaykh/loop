/**
 * Runtime policy values, sourced from the environment by the API and passed
 * down explicitly. Kept out of `@loop/policy` so that package stays pure and
 * free of process-level concerns — its tests construct limits by hand.
 */
export interface RuntimePolicy {
  readonly autonomy: 'off' | 'shadow' | 'on';
  readonly autoCapCents: number;
  readonly minConfidence: number;
  readonly killSwitch: boolean;
}

export const DEMO_POLICY: RuntimePolicy = {
  autonomy: 'shadow',
  autoCapCents: 25_000,
  minConfidence: 0.85,
  killSwitch: false,
};
