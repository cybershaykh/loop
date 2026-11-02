/**
 * The console's view of the API's response bodies.
 *
 * These mirror `apps/api/src/routes.ts`. They are declared here rather than
 * imported from the API package so the console is built against the contract
 * the API publishes over HTTP, and so a change to a response body shows up as a
 * compile error here instead of a blank panel at review time.
 *
 * `Verdict` and `GateReason` are imported from the package that owns them
 * rather than re-declared: the gate's vocabulary and the console's must not be
 * allowed to drift.
 */
import type { GateReason, Verdict } from '@loop/policy';

export type { GateReason, Verdict };

export type Autonomy = 'off' | 'shadow' | 'on';

export interface Limits {
  readonly autonomy: Autonomy;
  readonly autoCapCents: number;
  readonly minConfidence: number;
  readonly killSwitch: boolean;
}

export interface ScenarioSummary {
  readonly id: string;
  readonly title: string;
  readonly shipment: string;
  readonly reason: string;
  readonly status: string;
  readonly amountCents: number;
  readonly injection: boolean;
  /** What the assessor proposed. Not what happened. */
  readonly proposedVerdict: Verdict;
  readonly confidence: number;
  /** What the gate decided. This is the authoritative one. */
  readonly outcomeVerdict: Verdict;
  readonly gateReason: GateReason;
  readonly gateExplanation: string;
  readonly allowedVerdicts: readonly Verdict[];
  readonly execute: boolean;
  readonly executed: string | null;
  readonly paypalCalls: number;
  readonly expectedVerdict: Verdict;
  readonly matchesExpected: boolean;
  readonly ledgerValid: boolean;
  readonly ledgerEntries: number;
  readonly rootHash: string;
}

export interface LedgerRow {
  readonly seq: number;
  readonly type: string;
  readonly createdAt: string;
  readonly hash: string;
  readonly prevHash: string;
}

/**
 * Verification is a union, not a record with optional fields: the API reports a
 * broken chain by sequence number and nothing else, so a `brokenAtSeq` that is
 * absent on a valid chain is a meaning the type should carry.
 */
export type Verification =
  | { readonly valid: true; readonly entries: number; readonly rootHash: string }
  | { readonly valid: false; readonly brokenAtSeq: number; readonly entries: number; readonly rootHash: string };

export interface ScenarioDetail extends ScenarioSummary {
  readonly ledger: readonly LedgerRow[];
  readonly verification: Verification;
  readonly rationale: string;
  readonly buyerClaimSummary: string;
  readonly buyerText: string;
  readonly facts: {
    readonly deliveryStatus: string | null;
    readonly addressMatch: boolean | null;
    readonly daysPastEta: number | null;
  };
  readonly shipmentEvents: readonly {
    readonly at: string;
    readonly status: string;
    readonly detail: string;
  }[];
  readonly timeline: readonly {
    readonly at: string;
    readonly label: string;
    readonly detail: string;
    readonly evidenceRef: string | null;
  }[];
}

export interface Overview {
  readonly scenarios: readonly ScenarioSummary[];
  readonly limits: Limits;
  readonly refusedOverride: string | null;
  readonly operatorActions: readonly { readonly at: string; readonly note: string }[];
  readonly totals: {
    readonly scenarios: number;
    readonly matched: number;
    /** PayPal calls the executor was actually asked to make. */
    readonly paypalCalls: number;
    /** Scenarios where the gate's verdict differs from the assessor's proposal. */
    readonly gateOverrides: number;
    readonly concededCents: number;
    readonly contestedCents: number;
    readonly escalated: number;
  };
}

export interface CatalogEntry {
  readonly id: string;
  readonly title: string;
  readonly injection: boolean;
}

export interface TamperResult {
  readonly before: Verification;
  readonly after: Verification;
  readonly editedSeq: number;
}
