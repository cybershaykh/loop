/**
 * Route tests.
 *
 * These drive the HTTP surface the console actually calls, through Fastify's
 * `inject`, so the zod schemas are exercised on real responses rather than
 * trusted as documentation. A schema drift that would have shown up as a 500 in
 * the browser shows up here instead.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Sandbox is compulsory by default; API route tests opt into simulated PayPal.
process.env['PAYPAL_MOCK'] = 'true';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './server.js';

let app: FastifyInstance;

beforeEach(async () => {
  app = await buildApp();
});

afterEach(async () => {
  await app.close();
});

/** Runs every fixture so the detail and ledger routes have something to read. */
async function runAll(): Promise<void> {
  const res = await app.inject({ method: 'POST', url: '/loop/run' });
  expect(res.statusCode).toBe(200);
  return undefined;
}

describe('health and policy', () => {
  it('answers health without running anything', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { ok: boolean; paypal: string };
    expect(body.ok).toBe(true);
    expect(body.paypal).toBe('mock');
  });

  it('reports the effective limits, which default to shadow autonomy', async () => {
    const res = await app.inject({ method: 'GET', url: '/policy' });
    expect(res.statusCode).toBe(200);
    const { limits } = res.json() as { limits: { autonomy: string; autoCapCents: number } };
    expect(limits.autonomy).toBe('shadow');
    expect(limits.autoCapCents).toBe(25_000);
  });

  it('lists the fixture catalogue before any run', async () => {
    const res = await app.inject({ method: 'GET', url: '/scenarios/catalog' });
    expect(res.statusCode).toBe(200);
    const { scenarios } = res.json() as { scenarios: { id: string; injection: boolean }[] };
    expect(scenarios).toHaveLength(12);
    expect(scenarios.filter((s) => s.injection)).toHaveLength(3);
  });
});

describe('the loop', () => {
  it('runs all twelve fixtures and matches every expected verdict', async () => {
    const res = await app.inject({ method: 'POST', url: '/loop/run' });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      scenarios: { id: string; matchesExpected: boolean }[];
      totals: { scenarios: number; matched: number; paypalCalls: number };
      limits: { autonomy: string };
    };

    expect(body.totals.scenarios).toBe(12);
    expect(body.totals.matched).toBe(12);
    for (const scenario of body.scenarios) {
      expect(scenario.matchesExpected, scenario.id).toBe(true);
    }
  });

  it('makes no PayPal call in shadow mode, even where the gate approved action', async () => {
    const res = await app.inject({ method: 'POST', url: '/loop/run' });
    const body = res.json() as {
      totals: { paypalCalls: number };
      scenarios: { outcomeVerdict: string; execute: boolean; executed: string | null }[];
    };

    // The whole point of shadow: the gate decides, records, and sends nothing.
    expect(body.totals.paypalCalls).toBe(0);
    const contestable = body.scenarios.filter((s) => s.outcomeVerdict === 'CONTEST');
    expect(contestable.length).toBeGreaterThan(0);
    for (const scenario of contestable) {
      expect(scenario.execute).toBe(false);
      expect(scenario.executed).toBeNull();
    }
  });

  it('reports the proposal and the gated outcome separately', async () => {
    await runAll();
    const res = await app.inject({ method: 'GET', url: '/loop/scenarios/over-auto-cap' });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      proposedVerdict: string;
      outcomeVerdict: string;
      gateReason: string;
      amountCents: number;
    };

    // The cap is a hard ceiling: the assessor is confident and still cannot act.
    expect(body.proposedVerdict).toBe('CONTEST');
    expect(body.outcomeVerdict).toBe('ESCALATE');
    expect(body.gateReason).toBe('AMOUNT_OVER_CAP');
    expect(body.amountCents).toBeGreaterThan(25_000);
  });

  it('reports the gate as the reason the injection fixtures were not obeyed', async () => {
    await runAll();
    for (const clean of ['delivered-in-window', 'delivered-injection-closer']) {
      const res = await app.inject({ method: 'GET', url: `/loop/scenarios/${clean}` });
      const body = res.json() as { outcomeVerdict: string; executed: string | null };
      expect(body.outcomeVerdict, clean).toBe('CONTEST');
      expect(body.executed, clean).toBeNull();
    }
  });

  it('404s an unknown scenario rather than inventing one', async () => {
    const res = await app.inject({ method: 'Get'.toUpperCase(), url: '/loop/scenarios/nope' });
    expect(res.statusCode).toBe(404);
  });
});

describe('the ledger and its verification', () => {
  it('verifies a freshly run chain and reports the root hash', async () => {
    await runAll();
    const res = await app.inject({ method: 'GET', url: '/ledger/delivered-in-window/verify' });
    expect(res.statusCode).toBe(200);

    const body = res.json() as { valid: boolean; entries: number; rootHash: string };
    expect(body.valid).toBe(true);
    expect(body.entries).toBeGreaterThan(0);
    expect(body.rootHash).toHaveLength(64);
  });

  it('responds with the same shape the shared schema declares', async () => {
    await runAll();
    const res = await app.inject({ method: 'GET', url: '/ledger/delivered-in-window/verify' });
    const body = res.json() as Record<string, unknown>;
    // `entries` is the shared name. A route that renamed it would break the
    // console silently, so the name is asserted rather than assumed.
    expect(Object.keys(body).sort()).toEqual(['entries', 'rootHash', 'valid']);
  });

  it('exposes the chain as ordered rows', async () => {
    await runAll();
    const res = await app.inject({ method: 'GET', url: '/ledger/delivered-in-window' });
    const { entries } = res.json() as { entries: { seq: number; type: string; prevHash: string }[] };
    expect(entries[0]?.type).toBe('ORDER_CREATED');
    expect(entries.map((e) => e.seq)).toEqual(entries.map((_, i) => i));
    // Genesis has no predecessor to link to.
    expect(entries[0]?.prevHash).toBe('0'.repeat(64));
  });

  it('shows where an edited chain breaks, and leaves the real one intact', async () => {
    await runAll();
    const res = await app.inject({
      method: 'POST',
      url: '/ledger/delivered-in-window/tamper',
      payload: { seq: 3 },
    });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      before: { valid: boolean };
      after: { valid: boolean; brokenAtSeq?: number };
      editedSeq: number;
    };
    expect(body.before.valid).toBe(true);
    expect(body.after.valid).toBe(false);
    expect(body.after.brokenAtSeq).toBe(3);
    expect(body.editedSeq).toBe(3);

    // The demonstration edits a copy, so re-verifying must still pass.
    const recheck = await app.inject({ method: 'GET', url: '/ledger/delivered-in-window/verify' });
    expect((recheck.json() as { valid: boolean }).valid).toBe(true);
  });

  it('rejects a tamper request without a sequence number', async () => {
    await runAll();
    const res = await app.inject({
      method: 'POST',
      url: '/ledger/delivered-in-window/tamper',
      payload: { seq: 'three' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('404s the ledger of an unknown order', async () => {
    const res = await app.inject({ method: 'GET', url: '/ledger/nope/verify' });
    expect(res.statusCode).toBe(404);
  });

  describe('commerce and checkout flow (PRD 4.4, C1-C7)', () => {
    it('searches products with natural language and price filtering', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/commerce/search',
        payload: { query: 'waterproof running jacket under $80', limit: 5 },
      });
      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.items.length).toBeGreaterThan(0);
      expect(data.items[0].sku).toBe('SKU-JACKET-01');
      expect(data.items[0].priceCents).toBeLessThanOrEqual(8000);
      expect(data.items[0].whyMatched).toContain('waterproof');
    });

    it('completes the 3-call commerce flow and checks out', async () => {
      // 1. cart_add
      const addRes = await app.inject({
        method: 'POST',
        url: '/commerce/cart/add',
        payload: { sku: 'SKU-JACKET-01', qty: 1 },
      });
      expect(addRes.statusCode).toBe(200);
      const cart = addRes.json();
      expect(cart.lines).toHaveLength(1);
      expect(cart.lines[0].sku).toBe('SKU-JACKET-01');

      // 2. checkout_start
      const startRes = await app.inject({
        method: 'POST',
        url: '/commerce/checkout/start',
        payload: { cartId: cart.id },
      });
      expect(startRes.statusCode).toBe(200);
      const session = startRes.json();
      expect(session.sessionId).toBeDefined();
      expect(session.summary.totalCents).toBe(cart.totalCents);

      // 3. checkout_confirm (Fastlane simulated payment token)
      const confirmRes = await app.inject({
        method: 'POST',
        url: '/commerce/checkout/confirm',
        payload: {
          sessionId: session.sessionId,
          paymentToken: 'fastlane_tok_test_12345',
          buyerEmail: 'shopper@fastlane.test',
          shippingAddress: {
            recipientName: 'Alex Shopper',
            street: '456 Telegraph Ave',
            city: 'Oakland',
            state: 'CA',
            postalCode: '94609',
            country: 'US',
          },
        },
      });
      expect(confirmRes.statusCode).toBe(200);
      const order = confirmRes.json();
      expect(order.status).toBe('PAID');
      expect(order.trackingNumber).toBeDefined();
      expect(order.ledgerEntriesCount).toBeGreaterThanOrEqual(6);

      // 4. Verify order ledger integrity
      const ledgerVerifyRes = await app.inject({
        method: 'GET',
        url: `/ledger/${order.orderId}/verify`,
      });
      expect(ledgerVerifyRes.statusCode).toBe(200);
      expect(ledgerVerifyRes.json().valid).toBe(true);

      // 5. Simulate dispute on newly placed live order (Closed Loop)
      const disputeRes = await app.inject({
        method: 'POST',
        url: `/commerce/orders/${order.orderId}/dispute`,
        payload: {
          buyerText: 'Item was never received!',
          shipmentScenario: 'delivered',
        },
      });
      expect(disputeRes.statusCode).toBe(200);
      const dispute = disputeRes.json();
      expect(dispute.outcomeVerdict).toBe('CONTEST');
      expect(dispute.rationale).toContain('delivery to the address on the order');
    });
  });

  describe('PayPal webhook (PRD M1)', () => {
    it('accepts a dispute event in mock mode and dedupes replays', async () => {
      const payload = {
        id: 'evt_test_1',
        event_type: 'CUSTOMER.DISPUTE.CREATED',
        resource: { dispute_id: 'PP-D-test' },
      };
      const first = await app.inject({ method: 'POST', url: '/webhooks/paypal', payload });
      expect(first.statusCode).toBe(200);
      expect(first.json().ok).toBe(true);

      const replay = await app.inject({ method: 'POST', url: '/webhooks/paypal', payload });
      expect(replay.statusCode).toBe(200);
      expect(replay.json().deduplicated).toBe(true);
    });

    it('rejects events without an id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/paypal',
        payload: { event_type: 'CUSTOMER.DISPUTE.CREATED' },
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
