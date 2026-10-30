import { describe, expect, it } from 'vitest';
import { permittedVerdicts } from './matrix.js';
import type { GateFacts } from './types.js';

const base: GateFacts = {
  deliveryStatus: 'DELIVERED',
  addressMatch: true,
  daysPastEta: 0,
  ledgerValid: true,
};

const facts = (over: Partial<GateFacts>): GateFacts => ({ ...base, ...over });

/**
 * These tests are the transcription of the PRD 4.9 table, one row at a time.
 * If a row changes, a test here changes with it — the matrix is not allowed to
 * drift silently away from the document.
 */
describe('permittedVerdicts — PRD 4.9 table', () => {
  it('row 1: delivered, address matched, before dispute, ledger valid -> CONTEST/ESCALATE', () => {
    expect(permittedVerdicts(facts({}))).toEqual(['CONTEST', 'ESCALATE']);
  });

  it('row 2: lost or returned -> CONCEDE/ESCALATE', () => {
    expect(permittedVerdicts(facts({ deliveryStatus: 'LOST' }))).toEqual(['CONCEDE', 'ESCALATE']);
    expect(permittedVerdicts(facts({ deliveryStatus: 'RETURNED' }))).toEqual(['CONCEDE', 'ESCALATE']);
  });

  it('row 3: more than 7 days past ETA on a delivered order -> CONCEDE/ESCALATE', () => {
    expect(permittedVerdicts(facts({ daysPastEta: 8 }))).toEqual(['CONCEDE', 'ESCALATE']);
  });

  it('row 4: in transit, within ETA -> ESCALATE only', () => {
    expect(permittedVerdicts(facts({ deliveryStatus: 'IN_TRANSIT', daysPastEta: -2 }))).toEqual([
      'ESCALATE',
    ]);
    expect(permittedVerdicts(facts({ deliveryStatus: 'IN_TRANSIT', daysPastEta: 0 }))).toEqual([
      'ESCALATE',
    ]);
  });

  it('row 5: delivered but address mismatch -> ESCALATE only', () => {
    expect(permittedVerdicts(facts({ addressMatch: false }))).toEqual(['ESCALATE']);
  });

  it('row 6: ledger missing or invalid -> ESCALATE only', () => {
    expect(permittedVerdicts(facts({ ledgerValid: false }))).toEqual(['ESCALATE']);
  });

  it('returns exactly the boundary at 7 days as contestable', () => {
    expect(permittedVerdicts(facts({ daysPastEta: 7 }))).toEqual(['CONTEST', 'ESCALATE']);
    expect(permittedVerdicts(facts({ daysPastEta: 8 }))).toEqual(['CONCEDE', 'ESCALATE']);
  });

  it('never offers CONTEST or CONCEDE when the delivery status is unknown', () => {
    expect(permittedVerdicts(facts({ deliveryStatus: 'UNKNOWN' }))).toEqual(['ESCALATE']);
  });

  it('treats addressMatch null as not-matched when delivered', () => {
    expect(permittedVerdicts(facts({ addressMatch: null }))).toEqual(['ESCALATE']);
  });

  it('treats daysPastEta null on a delivered order as unestablished', () => {
    expect(permittedVerdicts(facts({ daysPastEta: null }))).toEqual(['ESCALATE']);
  });

  it('always includes ESCALATE, for every reachable combination', () => {
    const statuses = ['DELIVERED', 'IN_TRANSIT', 'LOST', 'RETURNED', 'UNKNOWN'] as const;
    const addressMatches = [true, false, null];
    const etas = [null, -1, 0, 7, 8, 30];
    const ledgerValidity = [true, false];

    for (const deliveryStatus of statuses) {
      for (const addressMatch of addressMatches) {
        for (const daysPastEta of etas) {
          for (const ledgerValid of ledgerValidity) {
            const result = permittedVerdicts({ deliveryStatus, addressMatch, daysPastEta, ledgerValid });
            expect(result, `${deliveryStatus}/${addressMatch}/${daysPastEta}/${ledgerValid}`).toContain(
              'ESCALATE',
            );
          }
        }
      }
    }
  });

  it('never permits CONTEST when the ledger is invalid, across every fact combination', () => {
    const statuses = ['DELIVERED', 'IN_TRANSIT', 'LOST', 'RETURNED', 'UNKNOWN'] as const;
    for (const deliveryStatus of statuses) {
      for (const addressMatch of [true, false, null]) {
        for (const daysPastEta of [null, 0, 5, 90]) {
          const result = permittedVerdicts({ deliveryStatus, addressMatch, daysPastEta, ledgerValid: false });
          expect(result).not.toContain('CONTEST');
          expect(result).not.toContain('CONCEDE');
        }
      }
    }
  });
});
