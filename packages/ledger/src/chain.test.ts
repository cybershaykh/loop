import { describe, expect, it } from 'vitest';
import { GENESIS_HASH, type LedgerEntry } from '@loop/shared';
import { buildEntry, chainRoot, computeHash, verifyChain } from './chain.js';

const T0 = '2026-10-24T00:00:00.000Z';

function chainOf(n: number): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  for (let i = 0; i < n; i += 1) {
    entries.push(
      buildEntry(
        { orderId: 'order_1', type: 'CART_CHANGED', payload: { i }, createdAt: T0 },
        entries,
      ),
    );
  }
  return entries;
}

describe('ledger chain', () => {
  it('links the first entry to the fixed genesis hash', () => {
    const [first] = chainOf(1);
    expect(first?.prevHash).toBe(GENESIS_HASH);
    expect(first?.seq).toBe(0);
  });

  it('assigns sequential seq numbers and links each entry to its predecessor', () => {
    const entries = chainOf(5);
    expect(entries.map((e) => e.seq)).toEqual([0, 1, 2, 3, 4]);
    for (let i = 1; i < entries.length; i += 1) {
      expect(entries[i]?.prevHash).toBe(entries[i - 1]?.hash);
    }
  });

  it('verifies an untouched chain', () => {
    const result = verifyChain(chainOf(5));
    expect(result.valid).toBe(true);
    expect(result.entries).toBe(5);
    expect(result.brokenAtSeq).toBeUndefined();
    expect(result.rootHash).toBe(chainRoot(chainOf(5)));
  });

  it('verifies an empty chain as valid with the genesis root', () => {
    expect(verifyChain([])).toEqual({
      valid: true,
      entries: 0,
      rootHash: GENESIS_HASH,
    });
  });

  // This is the live demo in PRD 3.5: green on an untouched order, red on a
  // tampered one. If these two tests ever pass together, the demo is a lie.
  it('detects an edited payload and reports where', () => {
    const entries = chainOf(4);
    const tampered = entries.map((e, i) =>
      i === 2 ? { ...e, payload: { i: 99 } } : e,
    );
    const result = verifyChain(tampered);
    expect(result.valid).toBe(false);
    expect(result.brokenAtSeq).toBe(2);
  });

  it('detects a deleted entry', () => {
    const entries = chainOf(4);
    const withGap = [entries[0]!, entries[1]!, entries[3]!].map((e, i) => ({ ...e, seq: i }));
    expect(verifyChain(withGap).valid).toBe(false);
  });

  it('detects reordered entries', () => {
    const entries = chainOf(4);
    const swapped = [entries[0]!, entries[2]!, entries[1]!, entries[3]!];
    expect(verifyChain(swapped).valid).toBe(false);
  });

  it('detects a forged entry that keeps the chain internally consistent', () => {
    // An attacker who recomputes hashes forward to cover their edit still
    // diverges from the original root, which is what the packet cites.
    const original = chainOf(4);
    const forgedUpTo = original.slice(0, 2);
    forgedUpTo.push(
      buildEntry(
        { orderId: 'order_1', type: 'DELIVERED', payload: { forged: true }, createdAt: T0 },
        forgedUpTo,
      ),
    );
    expect(verifyChain(forgedUpTo).valid).toBe(true);
    expect(chainRoot(forgedUpTo)).not.toBe(chainRoot(original));
  });

  it('produces a stable hash for identical logical input', () => {
    const a = chainOf(3);
    const b = chainOf(3);
    expect(a.map((e) => e.hash)).toEqual(b.map((e) => e.hash));
  });

  it('computes a 64-character hex hash', () => {
    const hash = computeHash(GENESIS_HASH, {
      type: 'ORDER_CREATED',
      payload: {},
      seq: 0,
      createdAt: T0,
    });
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
