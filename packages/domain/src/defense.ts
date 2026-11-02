import { gate } from '@loop/policy';
import type {
  AutonomyMode,
  Decision,
  EvidenceRef,
  GateFacts,
  GatedDecision,
  GateResult,
  PacketTimelineEntry,
  Verdict,
} from '@loop/policy';
import type { Assessor, AssessInput } from './assessor.js';
import { wrapBuyerText } from './assessor.js';
import type { Order } from './order.js';

/**
 * The three-stage defence flow (PRD 4.9).
 *
 *   assess  — LLM, no tools, untrusted input wrapped as data
 *   gate    — deterministic code, the only path to execution
 *   execute — narrow PayPal calls, reachable only through the gate
 *
 * The stages are separate functions with an explicit value passed between
 * them, rather than one method that does all three. That shape is what lets
 * the tests assert the gate independently: an assessor that returns anything
 * at all still cannot cause an execution, because the gate is the only caller
 * of the executor and it decides on facts the assessor never sees.
 */

/** The narrow surface the executor is allowed to use. */
export interface DisputeExecutor {
  /** Submits a seller response to PayPal. */
  contest(disputeId: string, decision: Decision, packet: ExecutionPacket): Promise<ExecuteResult>;
  /** Accepts the buyer's claim. */
  concede(disputeId: string, decision: Decision, packet: ExecutionPacket): Promise<ExecuteResult>;
}

export interface ExecutionPacket {
  readonly orderId: string;
  readonly ledgerRootHash: string;
  readonly evidenceRefs: readonly EvidenceRef[];
  readonly summary: string;
}

export interface ExecuteResult {
  readonly ok: boolean;
  readonly action: 'CONTESTED' | 'CONCEDED' | 'SKIPPED';
  readonly externalRef: string | null;
  readonly detail: string;
}

export interface DefenseLimits {
  readonly autonomy: AutonomyMode;
  readonly autoCapCents: number;
  readonly minConfidence: number;
  readonly killSwitch: boolean;
}

export interface DefenseInput {
  readonly order: Order;
  readonly disputeId: string;
  readonly reason: string;
  readonly status: string;
  readonly amountCents: number;
  readonly buyerText: string;
  readonly facts: GateFacts;
  readonly ledgerValid: boolean;
  readonly rootHash: string;
  readonly timeline: readonly PacketTimelineEntry[];
  readonly now: Date;
}

export interface DefenseOutcome {
  readonly decision: Decision;
  readonly gated: GateResult;
  readonly executed: ExecuteResult | null;
  /** What the console shows. Built by the caller from the packet builder. */
  readonly gatedDecision: GatedDecision;
}

/**
 * Runs assess -> gate -> execute and returns every intermediate value.
 *
 * Returning all three rather than just the result is deliberate: the console
 * shows what the model proposed AND what policy allowed, which is the whole
 * demonstration of the safety design. Collapsing them would hide the gate.
 */
export async function runDefense(
  input: DefenseInput,
  assessor: Assessor,
  executor: DisputeExecutor,
  limits: DefenseLimits,
): Promise<DefenseOutcome> {
  // --- Stage 1: assess ---------------------------------------------------
  const assessInput: AssessInput = {
    disputeId: input.disputeId,
    orderId: input.order.id,
    facts: input.facts,
    amountCents: input.amountCents,
    reason: input.reason,
    orderSummary: summariseOrder(input.order),
    // Wrapped here, at the boundary, so no caller can forget to do it.
    buyerText: wrapBuyerText(input.buyerText),
    evidenceRefs: input.timeline
      .map((t) => t.evidenceRef)
      .filter((r): r is string => r !== null),
  };

  const decision = await assessor.assess(assessInput);

  // --- Stage 2: gate -----------------------------------------------------
  const permittedByMatrix = gate(
    input.facts,
    {
      reason: input.reason as Parameters<typeof gate>[1]['reason'],
      status: input.status as Parameters<typeof gate>[1]['status'],
      proposedVerdict: decision.verdict,
      // Confidence is taken from the mechanism, not from a value the model
      // chose: a model that reports 1.0 on a coin-flip has not earned it.
      confidence: decision.confidence,
      amountCents: input.amountCents,
    },
    limits,
  );

  const gatedDecision: GatedDecision = {
    decision,
    proposedVerdict: decision.verdict,
    allowedVerdicts: [...permittedByMatrix.permitted],
    approved: permittedByMatrix.approved,
    gateReason: permittedByMatrix.reason,
    execute: permittedByMatrix.execute,
  };

  // --- Stage 3: execute --------------------------------------------------
  // The executor is only ever reached from here, and only when the gate said
  // so. There is no other call site.
  if (!permittedByMatrix.execute) {
    return {
      decision,
      gated: permittedByMatrix,
      executed: null,
      gatedDecision,
    };
  }

  const packet: ExecutionPacket = {
    orderId: input.order.id,
    ledgerRootHash: input.rootHash,
    evidenceRefs: decision.evidenceRefs,
    summary: decision.rationale,
  };

  const executed =
    permittedByMatrix.verdict === 'CONTEST'
      ? await executor.contest(input.disputeId, decision, packet)
      : permittedByMatrix.verdict === 'CONCEDE'
        ? await executor.concede(input.disputeId, decision, packet)
        : { ok: false, action: 'SKIPPED' as const, externalRef: null, detail: 'Escalated to human review.' };

  return { decision, gated: permittedByMatrix, executed, gatedDecision };
}

function summariseOrder(order: Order): string {
  const items = order.lines.map((l) => `${l.qty}x ${l.title}`).join(', ');
  return `Order ${order.id}: ${items} (total ${order.totalCents} cents ${order.currency})`;
}

/**
 * Applies an approve or override from the merchant console (PRD M3).
 *
 * A human override is still checked against the matrix: a merchant can decide
 * to escalate a contestable dispute, but cannot force Loop to contest one the
 * evidence does not support. Letting a human click past the safety rules would
 * make the whole design theatre.
 */
export function humanOverride(
  gated: GateResult,
  choice: Verdict,
  _reason: string,
): { allowed: boolean; verdict: Verdict; detail: string } {
  if (choice === 'ESCALATE') {
    return { allowed: true, verdict: 'ESCALATE', detail: 'Escalated to human review.' };
  }
  if (!gated.permitted.includes(choice)) {
    return {
      allowed: false,
      verdict: gated.verdict,
      detail: `Facts permit ${gated.permitted.join('/')}; ${choice} is not available for this dispute.`,
    };
  }
  return { allowed: true, verdict: choice, detail: `Merchant selected ${choice}.` };
}
