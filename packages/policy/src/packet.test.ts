import { describe, expect, it } from 'vitest';
import { gate } from './gate.js';
import { buildPacket, REDACTED_FIELDS } from './packet.js';
import { DEFAULT_LIMITS, type GateFacts, type GateContext } from './types.js';

const facts: GateFacts = {
  deliveryStatus: 'DELIVERED',
  addressMatch: true,
  daysPastEta: 0,
  ledgerValid: true,
};

/**
 * Builds a packet through the real gate. The proposed verdict is a parameter
 * because the interesting packet states are the ones the matrix reaches from
 * different rows: CONTEST only exists on the delivered row, CONCEDE only on
 * lost/returned/late, and everything else blocks.
 */
function packet(
  over: Partial<GateFacts> = {},
  contextOver: Partial<GateContext> = {},
) {
  const merged = { ...facts, ...over };
  const result = gate(
    merged,
    {
      reason: 'ITEM_NOT_RECEIVED',
      status: 'WAITING_FOR_SELLER_RESPONSE',
      proposedVerdict: 'CONTEST',
      confidence: 0.95,
      amountCents: 10_000,
      ...contextOver,
    },
    { ...DEFAULT_LIMITS, autonomy: 'on' },
  );
  return buildPacket({
    orderId: 'order_1',
    disputeId: 'dispute_1',
    rootHash: 'a'.repeat(64),
    facts: merged,
    gate: result,
    timeline: [
      {
        at: '2026-10-24T00:00:00.000Z',
        label: 'Order created',
        detail: 'Cart confirmed',
        evidenceRef: 'ledger:seq:3',
      },
    ],
  });
}

describe('evidence packet', () => {
  it('states the verdict and the gate reason', () => {
    const p = packet();
    expect(p.verdict).toBe('CONTEST');
    expect(p.gateReason).toBe('ALLOWED');
  });

  it('is always marked simulated', () => {
    expect(packet().simulated).toBe(true);
  });

  it('carries the ledger root hash for citation', () => {
    expect(packet().ledgerRootHash).toBe('a'.repeat(64));
  });

  it('lists the fields it refuses to render', () => {
    expect(packet().redactions).toEqual(REDACTED_FIELDS);
    expect(packet().redactions).toContain('buyerEmail');
    expect(packet().redactions).toContain('shippingAddress');
  });

  it('contains no plaintext email or address material in the serialised packet', () => {
    const serialised = JSON.stringify(packet());
    expect(serialised).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(serialised.toLowerCase()).not.toContain('street');
    expect(serialised.toLowerCase()).not.toContain('postcode');
  });

  it('explains a blocked decision in plain language', () => {
    const blocked = packet({ ledgerValid: false });
    expect(blocked.verdict).toBe('ESCALATE');
    expect(blocked.summary.toLowerCase()).toContain('ledger');
  });
});

describe('evidence packet summary', () => {
  it('blocks an address mismatch rather than implying a match', () => {
    const p = packet({ addressMatch: false });
    expect(p.verdict).toBe('ESCALATE');
    expect(p.summary).toContain('delivery address did not match the order');
    expect(p.summary).not.toContain('match confirmed');
  });

  it('describes a conceded lost parcel without claiming delivery', () => {
    const p = packet({ deliveryStatus: 'LOST', daysPastEta: 12 }, { proposedVerdict: 'CONCEDE' });
    expect(p.verdict).toBe('CONCEDE');
    expect(p.summary).toContain('Delivery status: LOST');
    expect(p.summary).not.toContain('Delivered to the address');
  });

  it('states a delivered order as a confirmed address match', () => {
    // A delivered status can only be approved with addressMatch === true, so
    // the summary never has to render an ambiguous match.
    const p = packet();
    expect(p.summary).toContain('match confirmed');
  });

  it('blocks rather than rendering an approved packet when the ETA is unknown', () => {
    // The 'unknown ETA' case is not a summary variant: the gate refuses it
    // outright, so no approved packet can be missing this fact.
    const p = packet({ deliveryStatus: 'LOST', daysPastEta: null }, { proposedVerdict: 'CONCEDE' });
    expect(p.verdict).toBe('ESCALATE');
    expect(p.gateReason).toBe('FACT_UNESTABLISHED');
    expect(p.summary).not.toContain('null');
    expect(p.summary).not.toContain('past promised ETA');
  });

  it('renders the delivered row with the timing the matrix relied on', () => {
    const p = packet();
    expect(p.summary).toContain('Delivered to the address on the order (match confirmed)');
    expect(p.summary).toContain('0 day(s) past promised ETA');
  });
});
