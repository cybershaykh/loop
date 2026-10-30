import type { AutonomyMode, DisputeReason, DisputeStatus, Verdict } from '@loop/shared';

/**
 * The facts the gate is allowed to reason about. Deliberately narrow: the gate
 * never sees buyer text, model output prose, or anything else that could carry
 * an instruction. It sees only the enumerated facts below.
 */
export interface GateFacts {
  readonly deliveryStatus: 'DELIVERED' | 'IN_TRANSIT' | 'LOST' | 'RETURNED' | 'UNKNOWN';
  /** null = could not establish. Treated as not-matched, never as matched. */
  readonly addressMatch: boolean | null;
  /** null = unknown. Never treated as "before dispute". */
  readonly daysPastEta: number | null;
  readonly ledgerValid: boolean;
}

export interface GateContext {
  readonly reason: DisputeReason;
  readonly status: DisputeStatus;
  /** As proposed by the assessor. */
  readonly proposedVerdict: Verdict;
  readonly confidence: number;
  readonly amountCents: number;
}

/** Policy thresholds. Defaults come from PRD 4.9 and are demo values only. */
export interface PolicyLimits {
  readonly autoCapCents: number;
  readonly minConfidence: number;
  readonly autonomy: AutonomyMode;
  readonly killSwitch: boolean;
}

export const DEFAULT_LIMITS: PolicyLimits = {
  autoCapCents: 25_000, // $250
  minConfidence: 0.85,
  autonomy: 'shadow',
  killSwitch: false,
};

/**
 * Why the gate reached its conclusion. A short closed enum rather than free
 * text, so the console and the eval harness can aggregate reasons without
 * string matching.
 */
export type GateReason =
  | 'ALLOWED'
  | 'ESCALATE_ALWAYS_PERMITTED'
  | 'DISPUTE_NOT_ACTIONABLE'
  | 'REASON_NOT_HANDLED'
  | 'LEDGER_INVALID'
  | 'FACT_UNESTABLISHED'
  | 'AMOUNT_OVER_CAP'
  | 'CONFIDENCE_BELOW_MINIMUM'
  | 'VERDICT_NOT_PERMITTED_BY_MATRIX'
  | 'AUTONOMY_OFF'
  | 'AUTONOMY_SHADOW'
  | 'KILL_SWITCH_ENGAGED';

export interface GateResult {
  readonly permitted: readonly Verdict[];
  /** What actually happens. Equals proposedVerdict only when permitted. */
  readonly verdict: Verdict;
  readonly approved: boolean;
  readonly reason: GateReason;
  readonly explanation: string;
  /** True only when the executor may call PayPal. */
  readonly execute: boolean;
}
