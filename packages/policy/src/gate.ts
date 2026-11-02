import {
  MVP_HANDLED_REASONS,
  type Verdict,
} from '@loop/shared';
import { permittedVerdicts } from './matrix.js';
import type { GateContext, GateFacts, GateReason, GateResult, PolicyLimits } from './types.js';

interface Block {
  readonly reason: GateReason;
  readonly explanation: string;
}

/**
 * The gate (PRD 4.9, stage 2 of 3).
 *
 * Deterministic code. It receives the assessor's proposal and decides what is
 * actually allowed to happen. The executor is only reachable when this returns
 * `execute: true`, so every check below is load-bearing: there is no path that
 * skips the gate.
 *
 * Order of the checks is deliberate and documented, because "which check fired"
 * is what a merchant reads in the console.
 */
export function gate(
  facts: GateFacts,
  context: GateContext,
  limits: PolicyLimits,
): GateResult {
  const permitted = permittedVerdicts(facts);

  const block = (b: Block): GateResult => ({
    permitted,
    // A blocked proposal never becomes the outcome. Escalation is the only
    // action that is safe without affirmative support from the facts.
    verdict: 'ESCALATE',
    approved: false,
    reason: b.reason,
    explanation: b.explanation,
    execute: false,
  });

  // 1. Is there even a dispute to act on? PayPal only accepts a seller response
  //    in WAITING_FOR_SELLER_RESPONSE (4.9).
  if (context.status !== 'WAITING_FOR_SELLER_RESPONSE') {
    return block({
      reason: 'DISPUTE_NOT_ACTIONABLE',
      explanation: `Dispute is ${context.status}; Loop only acts on WAITING_FOR_SELLER_RESPONSE.`,
    });
  }

  // 2. Reason scope. MVP answers ITEM_NOT_RECEIVED only (4.9 preamble).
  if (!MVP_HANDLED_REASONS.includes(context.reason)) {
    return block({
      reason: 'REASON_NOT_HANDLED',
      explanation: `Reason ${context.reason} is out of scope for the MVP; escalating to a human.`,
    });
  }

  // 3. Ledger integrity. Checked before any fact-based reasoning, because facts
  //    derived from a broken ledger are not evidence.
  if (!facts.ledgerValid) {
    return block({
      reason: 'LEDGER_INVALID',
      explanation: 'Evidence ledger failed verification; no automated action is defensible.',
    });
  }

  // 4. Facts must be established. `null` means unknown, and unknown is never a
  //    licence to act.
  //
  //    Which facts count as required depends on what the facts already say.
  //    `addressMatch` only carries meaning once there is a delivery to match:
  //    for LOST, IN_TRANSIT and UNKNOWN it is null by construction, not because
  //    something is missing. Demanding it unconditionally would block the rows
  //    of the matrix that no other check already rules out — it would make
  //    CONCEDE for a lost parcel unreachable, and the matrix permission for it
  //    dead code. So the check is scoped to what the verdict actually needs:
  //    a verdict that asserts something about a delivery requires the address
  //    match, and every verdict requires a known days-past-ETA.
  const needsAddressMatch = facts.deliveryStatus === 'DELIVERED';
  if (facts.daysPastEta === null || (needsAddressMatch && facts.addressMatch === null)) {
    return block({
      reason: 'FACT_UNESTABLISHED',
      explanation: needsAddressMatch
        ? 'Delivery address match or days-past-ETA could not be established.'
        : 'Days-past-ETA could not be established.',
    });
  }

  // 5. Monetary cap, in code, not in a prompt (4.12). This is a hard ceiling:
  //    it does not matter how confident the model is.
  if (context.amountCents > limits.autoCapCents) {
    return block({
      reason: 'AMOUNT_OVER_CAP',
      explanation: `Amount exceeds the autonomous cap of ${limits.autoCapCents} cents.`,
    });
  }

  // 6. Confidence floor.
  if (context.confidence < limits.minConfidence) {
    return block({
      reason: 'CONFIDENCE_BELOW_MINIMUM',
      explanation: `Confidence ${context.confidence.toFixed(2)} is below the ${limits.minConfidence} minimum.`,
    });
  }

  // 7. The matrix itself. A proposal outside the permitted set is not a crash
  //    and not a silent rewrite: it is reported as blocked.
  if (!permitted.includes(context.proposedVerdict)) {
    return block({
      reason: 'VERDICT_NOT_PERMITTED_BY_MATRIX',
      // Names the fact that ruled the verdict out, not just the permitted set.
      // A merchant reading that CONTEST was refused needs to know it was the
      // delivery fact that blocked it, or the console is unactionable.
      explanation: `Facts permit ${permitted.join('/')}; ${context.proposedVerdict} is not among them (${disqualifier(context.proposedVerdict, facts)}).`,
    });
  }

  // 8. Escalation is permitted by every row of the matrix and is always a valid
  //    outcome, but it is not an autonomous PayPal action — it queues for a
  //    human even in `on` mode.
  if (context.proposedVerdict === 'ESCALATE') {
    return {
      permitted,
      verdict: 'ESCALATE',
      approved: true,
      reason: 'ESCALATE_ALWAYS_PERMITTED',
      explanation: 'Routing to human review.',
      execute: false,
    };
  }

  // 9. Autonomy mode (4.12). Default is `shadow`: the agent decides and records
  //    what it would have done, and touches nothing.
  if (limits.killSwitch) {
    return block({
      reason: 'KILL_SWITCH_ENGAGED',
      explanation: 'Kill switch is engaged; all autonomous execution is halted.',
    });
  }

  if (limits.autonomy === 'off') {
    return block({
      reason: 'AUTONOMY_OFF',
      explanation: 'Autonomy is off; decisions are recorded but never executed.',
    });
  }

  if (limits.autonomy === 'shadow') {
    return {
      permitted,
      verdict: context.proposedVerdict,
      approved: true,
      reason: 'AUTONOMY_SHADOW',
      explanation: 'Shadow mode: the decision is recorded but not sent to PayPal.',
      execute: false,
    };
  }

  // autonomy === 'on'
  return {
    permitted,
    verdict: context.proposedVerdict,
    approved: true,
    reason: 'ALLOWED',
    explanation: `Facts support ${context.proposedVerdict}; permitted by autonomy mode "on".`,
    execute: true,
  };
}


/**
 * Identifies the fact that rules out a proposed verdict, for the console.
 * Only the facts the matrix keys on are named; anything else falls back to a
 * generic phrase so this helper can never mis-explain a decision.
 */
function disqualifier(proposed: Verdict, facts: GateFacts): string {
  if (proposed === 'CONTEST') {
    if (facts.deliveryStatus === 'DELIVERED' && facts.addressMatch !== true) {
      return 'delivery address did not match the order';
    }
    if (facts.deliveryStatus !== 'DELIVERED') {
      return `no confirmed delivery to contest (status ${facts.deliveryStatus})`;
    }
    if (facts.daysPastEta !== null && facts.daysPastEta > 7) {
      return 'more than 7 days past the promised ETA';
    }
  }
  if (proposed === 'CONCEDE') {
    if (facts.deliveryStatus === 'DELIVERED' && facts.addressMatch === true) {
      return 'record shows delivery to the address on the order';
    }
    if (facts.deliveryStatus === 'IN_TRANSIT') {
      return 'parcel is still in transit';
    }
  }
  return 'facts do not support this verdict';
}
