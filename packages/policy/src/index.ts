export * from './types.js';
export * from './matrix.js';
export * from './gate.js';
export * from './packet.js';

/**
 * Re-exported so consumers of the policy package do not have to reach into
 * `@loop/shared` for the vocabulary the policy API is written in: a caller
 * reading `gate(facts, context, limits)` should be able to name `GateFacts`,
 * `Verdict` and `AutonomyMode` from the same module. `@loop/shared` stays the
 * single source of truth; this is a pass-through, not a second definition.
 */
export type {
  AutonomyMode,
  Decision,
  DisputeReason,
  DisputeStatus,
  EvidenceRef,
  GatedDecision,
  LedgerVerification,
  Verdict,
} from '@loop/shared';
