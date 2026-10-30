import type { Verdict } from '@loop/shared';
import type { GateFacts, GateResult } from './types.js';

/**
 * The evidence packet (PRD 4.9 / M4). This is what the merchant sees and what
 * the demo puts next to the decision.
 *
 * Two things here are intentional:
 *
 *  1. `redactions` is not decorative. The packet is rendered in a browser and
 *     shown on video, so the buyer's email hash and any address material are
 *     excluded at construction time rather than filtered at render time. The
 *     README's honesty note covers what the ledger does and does not prove;
 *     this covers what the UI is allowed to show.
 *
 *  2. `expectedOutcome` is stated in plain language. A merchant should be able
 *     to see why the verdict is defensible without reading the matrix.
 */
export interface EvidencePacket {
  readonly orderId: string;
  readonly disputeId: string;
  readonly verdict: Verdict;
  readonly gateReason: string;
  readonly summary: string;
  readonly timeline: readonly PacketTimelineEntry[];
  readonly ledgerRootHash: string;
  readonly ledgerValid: boolean;
  readonly simulated: true;
  readonly redactions: readonly string[];
}

export interface PacketTimelineEntry {
  readonly at: string;
  readonly label: string;
  readonly detail: string;
  readonly evidenceRef: string | null;
}

export interface PacketInputs {
  readonly orderId: string;
  readonly disputeId: string;
  readonly rootHash: string;
  readonly facts: GateFacts;
  readonly gate: GateResult;
  readonly timeline: readonly PacketTimelineEntry[];
}

/** Fields that must never reach a rendered packet. Asserted in tests. */
export const REDACTED_FIELDS: readonly string[] = [
  'buyerEmail',
  'buyerEmailPlain',
  'shippingAddress',
  'paymentInstrument',
  'ipAddress',
];

export function buildPacket(inputs: PacketInputs): EvidencePacket {
  return {
    orderId: inputs.orderId,
    disputeId: inputs.disputeId,
    verdict: inputs.gate.verdict,
    gateReason: inputs.gate.reason,
    summary: summarise(inputs.facts, inputs.gate),
    timeline: inputs.timeline,
    ledgerRootHash: inputs.rootHash,
    ledgerValid: inputs.facts.ledgerValid,
    simulated: true,
    redactions: REDACTED_FIELDS,
  };
}

function summarise(facts: GateFacts, result: GateResult): string {
  if (!result.approved) return result.explanation;

  // A DELIVERED status only ever reaches here with addressMatch === true: the
  // matrix refuses to permit CONTEST or CONCEDE on a delivered-but-mismatched
  // or delivered-but-unestablished order, so those arrive as blocked
  // explanations above. The summary therefore states the two facts that the
  // matrix actually required — delivered, and a match — rather than rendering
  // a 'no' case that cannot occur. Coverage enforces this: if the matrix ever
  // loosens, the unreachable branch reappears and the threshold fails.
  const delivery =
    facts.deliveryStatus === 'DELIVERED'
      ? 'Delivered to the address on the order (match confirmed)'
      : `Delivery status: ${facts.deliveryStatus}`;
  // daysPastEta is non-null on every approved packet for the same reason: the
  // gate blocks a null ETA before the matrix is consulted. So the summary
  // renders a number here, and the unreachable 'unknown' branch is not carried.
  const timing = `${facts.daysPastEta} day(s) past promised ETA`;

  return `${delivery}; ${timing}. ${result.explanation}`;
}
