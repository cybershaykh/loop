import type { Verdict } from '@loop/shared';
import type { GateFacts } from './types.js';

/**
 * The verdict matrix (PRD 4.9).
 *
 * This function is the whole safety argument. It is pure, total, and has no
 * I/O, which is what makes it testable to 100% branch coverage — the claim the
 * PRD makes in WP4.
 *
 * The asymmetry is the point: a verdict is only permitted when the facts
 * affirmatively support it. Missing or ambiguous facts never make CONTEST or
 * CONCEDE available, because both of those actions tell PayPal something the
 * merchant would then have to live with. ESCALATE is always in the set, so
 * "we could not establish the facts" degrades to a human, never to an
 * automatic payment outcome.
 */
export function permittedVerdicts(facts: GateFacts): readonly Verdict[] {
  const always: readonly Verdict[] = ['ESCALATE'];

  // Ledger invalid: nothing downstream of an unverifiable record is trustworthy.
  if (!facts.ledgerValid) return always;

  // Address mismatch with a delivery claim is the classic "delivered to the
  // wrong place" case. Do not contest on a record that contradicts itself.
  if (facts.deliveryStatus === 'DELIVERED' && facts.addressMatch !== true) {
    return always;
  }

  // In transit and still inside the promised window: not yet a dispute we can
  // answer on the merits.
  if (facts.deliveryStatus === 'IN_TRANSIT') {
    if (facts.daysPastEta === null || facts.daysPastEta <= 0) return always;
    // Past ETA while still in transit is genuinely ambiguous — the parcel may
    // simply be late. Still not something an agent should concede unilaterally.
    return always;
  }

  if (facts.deliveryStatus === 'LOST' || facts.deliveryStatus === 'RETURNED') {
    return ['CONCEDE', 'ESCALATE'];
  }

  if (facts.deliveryStatus === 'DELIVERED') {
    // Reaching here means addressMatch === true (checked above).
    if (facts.daysPastEta === null) return always;
    if (facts.daysPastEta > 7) return ['CONCEDE', 'ESCALATE'];
    return ['CONTEST', 'ESCALATE'];
  }

  // UNKNOWN delivery status.
  return always;
}
