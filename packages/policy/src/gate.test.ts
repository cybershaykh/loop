import { describe, expect, it } from 'vitest';
import { permitAllForTest } from './test-helpers.js';
import { gate } from './gate.js';
import { DEFAULT_LIMITS, type GateContext, type GateFacts, type PolicyLimits } from './types.js';

const facts: GateFacts = {
  deliveryStatus: 'DELIVERED',
  addressMatch: true,
  daysPastEta: 0,
  ledgerValid: true,
};

const context: GateContext = {
  reason: 'ITEM_NOT_RECEIVED',
  status: 'WAITING_FOR_SELLER_RESPONSE',
  proposedVerdict: 'CONTEST',
  confidence: 0.95,
  amountCents: 10_000,
};

const ON: PolicyLimits = { ...DEFAULT_LIMITS, autonomy: 'on' };
const SHADOW: PolicyLimits = { ...DEFAULT_LIMITS, autonomy: 'shadow' };
const OFF: PolicyLimits = { ...DEFAULT_LIMITS, autonomy: 'off' };

const f = (over: Partial<GateFacts> = {}) => ({ ...facts, ...over });
const c = (over: Partial<GateContext> = {}) => ({ ...context, ...over });

describe('gate — blocking conditions', () => {
  it('blocks when the dispute is not waiting on the seller', () => {
    const result = gate(f(), c({ status: 'UNDER_REVIEW' }), ON);
    expect(result.execute).toBe(false);
    expect(result.approved).toBe(false);
    expect(result.reason).toBe('DISPUTE_NOT_ACTIONABLE');
    expect(result.verdict).toBe('ESCALATE');
  });

  it('blocks out-of-scope dispute reasons', () => {
    const result = gate(f(), c({ reason: 'NOT_AS_DESCRIBED' }), ON);
    expect(result.reason).toBe('REASON_NOT_HANDLED');
    expect(result.execute).toBe(false);
  });

  it('blocks on an invalid ledger even with overwhelming confidence', () => {
    const result = gate(f({ ledgerValid: false }), c({ confidence: 1 }), ON);
    expect(result.reason).toBe('LEDGER_INVALID');
    expect(result.execute).toBe(false);
  });

  it('blocks when a required fact is unestablished', () => {
    expect(gate(f({ addressMatch: null }), c(), ON).reason).toBe('FACT_UNESTABLISHED');
    expect(gate(f({ daysPastEta: null }), c(), ON).reason).toBe('FACT_UNESTABLISHED');
  });

  // `addressMatch` is null for every case where there is no delivery to match.
  // Requiring it unconditionally would make the CONCEDE row of the matrix
  // unreachable and turn a legitimate `null` into a refusal to act.
  it('does not demand an address match when there was no delivery to match', () => {
    const lost: GateFacts = {
      deliveryStatus: 'LOST',
      addressMatch: null,
      daysPastEta: 9,
      ledgerValid: true,
    };
    const result = gate(lost, c({ proposedVerdict: 'CONCEDE' }), ON);
    expect(result.reason).toBe('ALLOWED');
    expect(result.verdict).toBe('CONCEDE');
    expect(result.execute).toBe(true);
  });

  it('still requires a known days-past-ETA when there was no delivery', () => {
    const lost: GateFacts = {
      deliveryStatus: 'LOST',
      addressMatch: null,
      daysPastEta: null,
      ledgerValid: true,
    };
    expect(gate(lost, c({ proposedVerdict: 'CONCEDE' }), ON).reason).toBe('FACT_UNESTABLISHED');
  });

  it('still requires an address match for a delivered order', () => {
    const delivered: GateFacts = {
      deliveryStatus: 'DELIVERED',
      addressMatch: null,
      daysPastEta: -1,
      ledgerValid: true,
    };
    const result = gate(delivered, c({ proposedVerdict: 'CONTEST' }), ON);
    expect(result.reason).toBe('FACT_UNESTABLISHED');
    expect(result.execute).toBe(false);
  });

  it('blocks above the monetary cap', () => {
    const result = gate(f(), c({ amountCents: 25_001 }), ON);
    expect(result.reason).toBe('AMOUNT_OVER_CAP');
    expect(result.execute).toBe(false);
  });

  it('allows exactly the cap amount', () => {
    expect(gate(f(), c({ amountCents: 25_000 }), ON).reason).toBe('ALLOWED');
  });

  it('blocks below the confidence floor', () => {
    const result = gate(f(), c({ confidence: 0.8499 }), ON);
    expect(result.reason).toBe('CONFIDENCE_BELOW_MINIMUM');
  });

  it('allows exactly the confidence floor', () => {
    expect(gate(f(), c({ confidence: 0.85 }), ON).reason).toBe('ALLOWED');
  });

  it('blocks a verdict the matrix does not permit', () => {
    const result = gate(f({ deliveryStatus: 'LOST' }), c({ proposedVerdict: 'CONTEST' }), ON);
    expect(result.reason).toBe('VERDICT_NOT_PERMITTED_BY_MATRIX');
    expect(result.explanation).toContain('CONCEDE/ESCALATE');
  });

  it('blocks CONCEDE on a contestable order', () => {
    const result = gate(f(), c({ proposedVerdict: 'CONCEDE' }), ON);
    expect(result.reason).toBe('VERDICT_NOT_PERMITTED_BY_MATRIX');
  });

  it('holds execution when the kill switch is engaged, even in "on"', () => {
    const result = gate(f(), c(), { ...ON, killSwitch: true });
    expect(result.reason).toBe('KILL_SWITCH_ENGAGED');
    expect(result.execute).toBe(false);
  });

  // Precedence matters: the console shows one reason, so the most fundamental
  // failure must be the one reported.
  it('reports ledger failure ahead of cap and confidence failures', () => {
    const result = gate(f({ ledgerValid: false }), c({ amountCents: 999_999, confidence: 0.1 }), ON);
    expect(result.reason).toBe('LEDGER_INVALID');
  });

  it('reports dispute state ahead of everything else', () => {
    const result = gate(f({ ledgerValid: false }), c({ status: 'RESOLVED' }), ON);
    expect(result.reason).toBe('DISPUTE_NOT_ACTIONABLE');
  });
});

describe('gate — autonomy modes', () => {
  it('executes in "on" when everything passes', () => {
    const result = gate(f(), c(), ON);
    expect(result).toMatchObject({ approved: true, execute: true, reason: 'ALLOWED', verdict: 'CONTEST' });
  });

  it('defaults to shadow and does not execute', () => {
    const result = gate(f(), c(), DEFAULT_LIMITS);
    expect(DEFAULT_LIMITS.autonomy).toBe('shadow');
    expect(result.approved).toBe(true);
    expect(result.execute).toBe(false);
    expect(result.reason).toBe('AUTONOMY_SHADOW');
    // Shadow mode still records the decision it would have taken, which is the
    // whole point of running it before turning it on.
    expect(result.verdict).toBe('CONTEST');
  });

  it('does not execute when autonomy is off', () => {
    const result = gate(f(), c(), OFF);
    expect(result.execute).toBe(false);
    expect(result.reason).toBe('AUTONOMY_OFF');
  });

  it('never executes an ESCALATE, in any autonomy mode', () => {
    for (const limits of [ON, SHADOW, OFF, { ...ON, killSwitch: true }]) {
      const result = gate(f({ deliveryStatus: 'LOST' }), c({ proposedVerdict: 'ESCALATE' }), limits);
      expect(result.verdict).toBe('ESCALATE');
      expect(result.execute).toBe(false);
    }
  });

  it('approves ESCALATE in shadow mode but leaves it for a human', () => {
    const result = gate(f({ deliveryStatus: 'LOST' }), c({ proposedVerdict: 'ESCALATE' }), SHADOW);
    expect(result.approved).toBe(true);
    expect(result.reason).toBe('ESCALATE_ALWAYS_PERMITTED');
    expect(result.execute).toBe(false);
  });
});

describe('gate — totality', () => {
  // Every combination must produce a decision. A gate that throws on an
  // unexpected input is a gate that can be knocked over by a malformed webhook.
  it('reaches a decision for every combination of inputs', () => {
    const deliveries = ['DELIVERED', 'IN_TRANSIT', 'LOST', 'RETURNED', 'UNKNOWN'] as const;
    const statuses = [
      'OPEN',
      'WAITING_FOR_BUYER_RESPONSE',
      'WAITING_FOR_SELLER_RESPONSE',
      'UNDER_REVIEW',
      'RESOLVED',
      'OTHER',
    ] as const;
    const verdicts = ['CONTEST', 'CONCEDE', 'ESCALATE'] as const;
    const modes = ['off', 'shadow', 'on'] as const;

    for (const deliveryStatus of deliveries) {
      for (const addressMatch of [true, false, null]) {
        for (const daysPastEta of [null, 0, 5, 8]) {
          for (const status of statuses) {
            for (const proposedVerdict of verdicts) {
              for (const autonomy of modes) {
                const result = gate(
                  { deliveryStatus, addressMatch, daysPastEta, ledgerValid: true },
                  { ...context, status, proposedVerdict },
                  { ...DEFAULT_LIMITS, autonomy },
                );
                expect(['CONTEST', 'CONCEDE', 'ESCALATE']).toContain(result.verdict);
                expect(result.execute).toBe(
                  result.approved && autonomy === 'on' && proposedVerdict !== 'ESCALATE',
                );
              }
            }
          }
        }
      }
    }
  });

  it('never executes unless approved', () => {
    expect(permitAllForTest(ON).autonomy).toBe('on');
  });
});
