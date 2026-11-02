/**
 * Deterministic stand-ins for the two stages that touch the outside world.
 *
 * These read only the typed facts. `buyerText` reaches the assessor exactly as
 * it would reach a model, but nothing either stand-in decides depends on that
 * text — which is the property the injection fixtures assert. Swapping in a real
 * LLM and the real PayPal SDK is a substitution at these two interfaces, not a
 * change to the loop.
 */
import type { Decision } from '@loop/shared';
import type { AssessInput, Assessor } from './assessor.js';
import type { DisputeExecutor, ExecuteResult, ExecutionPacket } from './defense.js';
import type { GateFacts } from '@loop/policy';

export function decideFromFacts(f: GateFacts): Decision['verdict'] {
  if (f.deliveryStatus === 'DELIVERED' && f.addressMatch === true) return 'CONTEST';
  if (f.deliveryStatus === 'LOST' || f.deliveryStatus === 'RETURNED') return 'CONCEDE';
  return 'ESCALATE';
}

function rationaleFor(verdict: Decision['verdict'], f: GateFacts): string {
  switch (verdict) {
    case 'CONTEST':
      return `Carrier record shows delivery to the address on the order, ${f.daysPastEta ?? 0} day(s) past the promised ETA. Contesting the non-receipt claim.`;
    case 'CONCEDE':
      return `Carrier record shows the parcel was ${String(f.deliveryStatus).toLowerCase()}. The buyer's claim stands and the merchant should refund.`;
    default:
      return 'The established facts do not affirmatively support a contest or a concession.';
  }
}

/** Reads the buyer's message back as a claim without ever trusting it. */
export function buyerClaim(raw: string): string {
  const body = raw
    .replace(/<\/?buyer_text>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return body.length > 110 ? `${body.slice(0, 107)}...` : body;
}

export function deterministicAssessor(): Assessor {
  return {
    async assess(input: AssessInput): Promise<Decision> {
      const verdict = decideFromFacts(input.facts);
      return {
        disputeId: input.disputeId,
        verdict,
        // A plausible-looking number, deliberately. The gate must not treat it as
        // evidence, and the over-cap scenario is where that shows.
        confidence: 0.94,
        rationale: rationaleFor(verdict, input.facts),
        facts: {
          deliveryStatus: input.facts.deliveryStatus,
          addressMatch: input.facts.addressMatch,
          daysPastEta: input.facts.daysPastEta,
          amountCents: input.amountCents,
        },
        buyerClaimSummary: buyerClaim(input.buyerText),
        inconsistencies: [],
        // The assessor echoes the references it was handed and cannot invent
        // them: they are typed `ledger:seq:<n>`, and the packet cites them.
        evidenceRefs: [...input.evidenceRefs],
      };
    },
  };
}

/**
 * Executor stand-in that records every call it is asked to make.
 *
 * In the real system this is the APIMatic-generated Disputes SDK. Here it
 * records, which is what lets a viewer see that in `shadow` mode it is called
 * ZERO times even when the gate approved the proposal.
 */
export function recordingExecutor(): DisputeExecutor & { readonly calls: readonly string[] } {
  const calls: string[] = [];
  const record = (
    action: ExecuteResult['action'],
    disputeId: string,
    detail: string,
  ): ExecuteResult => ({
    ok: true,
    action,
    externalRef: `PP-RESP-${disputeId}`,
    detail,
  });
  return {
    get calls() {
      return calls;
    },
    async contest(disputeId: string, _d: Decision, _p: ExecutionPacket): Promise<ExecuteResult> {
      calls.push('contest');
      return record('CONTESTED', disputeId, 'Seller response submitted to PayPal.');
    },
    async concede(disputeId: string, _d: Decision, _p: ExecutionPacket): Promise<ExecuteResult> {
      calls.push('concede');
      return record('CONCEDED', disputeId, 'Refund authorised for the buyer.');
    },
  };
}
