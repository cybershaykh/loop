import { describe, expect, it } from 'vitest';
import { appendLedger } from './order.js';
import { MemoryOrderStore, createMemoryStore } from './store.js';
import { T0, newOrder } from './test-helpers.js';
import { fixedClock } from './clock.js';

function seed(store: MemoryOrderStore, id: string, createdAt = T0.toISOString()) {
  store.put({ orderId: id, order: newOrder(id), createdAt, updatedAt: createdAt });
}

describe('MemoryOrderStore', () => {
  it('reads back what was put in', () => {
    const store = createMemoryStore();
    seed(store, 'ord_a');
    expect(store.get('ord_a')?.orderId).toBe('ord_a');
    expect(store.get('ord_missing')).toBeUndefined();
  });

  it('lists orders newest first, which is the console queue order', () => {
    const store = createMemoryStore();
    seed(store, 'ord_old', '2026-03-01T00:00:00.000Z');
    seed(store, 'ord_new', '2026-03-02T00:00:00.000Z');
    seed(store, 'ord_mid', '2026-03-01T12:00:00.000Z');
    expect(store.list()).toEqual(['ord_new', 'ord_mid', 'ord_old']);
  });

  it('verifies a chain through the store', () => {
    const store = createMemoryStore();
    seed(store, 'ord_a');
    expect(store.verify('ord_a')).toMatchObject({ valid: true, entries: 1 });
  });

  it('throws on an unknown order rather than returning a genesis-only result', () => {
    const store = createMemoryStore();
    expect(() => store.verify('ord_nope')).toThrow(/Unknown order/);
    expect(() => store.rootHash('ord_nope')).toThrow(/Unknown order/);
  });

  it('returns the chain tip as the root hash', () => {
    const store = createMemoryStore();
    seed(store, 'ord_a');
    const record = store.get('ord_a')!;
    expect(store.rootHash('ord_a')).toBe(record.order.ledger[0]!.hash);
  });

  it('applies an update and stamps updatedAt from the clock', async () => {
    const clock = fixedClock(T0);
    const store = createMemoryStore(clock);
    seed(store, 'ord_a');

    clock.advanceDays(1);
    const next = await store.update('ord_a', (r) => ({
      ...r,
      order: appendLedger(r.order, 'CART_CHANGED', { qty: 2 }, clock.now()),
    }));

    expect(next.order.ledger).toHaveLength(2);
    expect(next.updatedAt).toBe(new Date(T0.getTime() + 86_400_000).toISOString());
  });

  it('rejects an update to an unknown order', async () => {
    const store = createMemoryStore();
    await expect(store.update('ord_nope', (r) => r)).rejects.toThrow(/Unknown order/);
  });

  it('serialises concurrent appends so the chain never forks', async () => {
    // The fork this guards against: two appends that both read seq 0 and both
    // link to the same prevHash, leaving a chain verifyChain reports as broken.
    const store = createMemoryStore();
    seed(store, 'ord_a');

    await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        store.update('ord_a', (r) =>
          ({ ...r, order: appendLedger(r.order, 'CARRIER_EVENT', { i }, T0) }),
        ),
      ),
    );

    const record = store.get('ord_a')!;
    expect(record.order.ledger).toHaveLength(26);
    expect(record.order.ledger.map((e) => e.seq)).toEqual(
      Array.from({ length: 26 }, (_, i) => i),
    );
    for (let i = 1; i < record.order.ledger.length; i += 1) {
      expect(record.order.ledger[i]!.prevHash).toBe(record.order.ledger[i - 1]!.hash);
    }
    expect(store.verify('ord_a').valid).toBe(true);
  });

  it('keeps the per-order queue alive after a rejected update', async () => {
    const store = createMemoryStore();
    seed(store, 'ord_a');

    await expect(
      store.update('ord_a', () => {
        throw new Error('mutate blew up');
      }),
    ).rejects.toThrow('mutate blew up');

    const next = await store.update('ord_a', (r) =>
      ({ ...r, order: appendLedger(r.order, 'CART_CHANGED', { ok: true }, T0) }),
    );
    expect(next.order.ledger).toHaveLength(2);
  });

  it('does not serialise across different orders', async () => {
    const store = createMemoryStore();
    seed(store, 'ord_a');
    seed(store, 'ord_b');

    const [a, b] = await Promise.all([
      store.update('ord_a', (r) => ({ ...r, order: appendLedger(r.order, 'CART_CHANGED', {}, T0) })),
      store.update('ord_b', (r) => ({ ...r, order: appendLedger(r.order, 'CART_CHANGED', {}, T0) })),
    ]);

    expect(a.orderId).toBe('ord_a');
    expect(b.orderId).toBe('ord_b');
    expect(store.verify('ord_a').valid).toBe(true);
    expect(store.verify('ord_b').valid).toBe(true);
  });
});
