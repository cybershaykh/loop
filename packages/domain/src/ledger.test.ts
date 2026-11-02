import { describe, expect, it } from 'vitest';
import { verifyChain } from '@loop/ledger';
import { GENESIS_HASH } from '@loop/shared';
import { T0, newOrder, carrier, ship } from './test-helpers.js';
import {
  attachShipment,
  recordCarrierEvent,
  appendLedger,
  attachCapture,
  markDisputeOpened,
  factsFor,
  shipmentScenarioOf,
} from './order.js';

describe('order ledger', () => {
  it('starts with a single ORDER_CREATED entry linked to genesis', () => {
    const order = newOrder();
    expect(order.ledger).toHaveLength(1);
    const entry = order.ledger[0]!;
    expect(entry.type).toBe('ORDER_CREATED');
    expect(entry.seq).toBe(0);
    expect(entry.prevHash).toBe(GENESIS_HASH);
  });

  it('produces a valid chain across the buy -> ship -> deliver path', () => {
    const order = newOrder();
    const shipment = ship(order, 'delivered');
    let next = attachShipment(order, shipment, T0);
    for (const event of shipment.events) {
      next = recordCarrierEvent(next, event, shipment, T0);
    }

    const verification = verifyChain(next.ledger);
    expect(verification.valid).toBe(true);
    expect(verification.entries).toBe(next.ledger.length);
    // Three carrier events: out for delivery, the delivery scan itself, then
    // the DELIVERED summary entry that records the address match as a fact.
    expect(next.ledger.map((e) => e.type)).toEqual([
      'ORDER_CREATED',
      'SHIPPED',
      'CARRIER_EVENT',
      'CARRIER_EVENT',
      'CARRIER_EVENT',
      'DELIVERED',
    ]);
  });

  it('links every entry to its predecessor, with no gaps in seq', () => {
    let order = newOrder();
    order = appendLedger(order, 'CART_CHANGED', { note: 'qty 1 -> 2' }, T0);
    order = appendLedger(order, 'CONSENT_GIVEN', { channel: 'chat' }, T0);

    expect(order.ledger.map((e) => e.seq)).toEqual([0, 1, 2]);
    for (let i = 1; i < order.ledger.length; i += 1) {
      expect(order.ledger[i]!.prevHash).toBe(order.ledger[i - 1]!.hash);
    }
  });

  it('detects a payload edited after the fact', () => {
    const order = appendLedger(newOrder(), 'CART_CHANGED', { qty: 1 }, T0);
    const tampered = order.ledger.map((e, i) =>
      i === 1 ? { ...e, payload: { qty: 99 } } : e,
    );

    const verification = verifyChain(tampered);
    expect(verification.valid).toBe(false);
    expect(verification.brokenAtSeq).toBe(1);
  });

  it('detects a removed entry', () => {
    let order = newOrder();
    order = appendLedger(order, 'CART_CHANGED', { qty: 2 }, T0);
    order = appendLedger(order, 'CONSENT_GIVEN', { channel: 'chat' }, T0);

    const withoutMiddle = [order.ledger[0]!, order.ledger[2]!];
    const verification = verifyChain(withoutMiddle);
    expect(verification.valid).toBe(false);
    expect(verification.brokenAtSeq).toBe(2);
  });

  it('records the address match at delivery time, not on demand', () => {
    const order = newOrder();
    const shipment = ship(order, 'address_mismatch');
    let next = attachShipment(order, shipment, T0);
    for (const event of shipment.events) {
      next = recordCarrierEvent(next, event, shipment, T0);
    }

    const delivered = next.ledger.find((e) => e.type === 'DELIVERED')!;
    expect(delivered.payload).toMatchObject({ addressMatch: false, simulated: true });
  });

  it('marks shipment evidence as simulated on every entry', () => {
    const order = newOrder();
    const shipment = carrier().create({
      orderId: order.id,
      scenario: 'in_transit',
      promisedEta: new Date(T0.getTime() + 86_400_000),
      shippedAt: T0,
      addressMatch: true,
    });
    const next = attachShipment(order, shipment, T0);
    expect(next.ledger[1]!.payload).toMatchObject({ simulated: true });
  });
});

describe('order lifecycle entries', () => {
  it('records the PayPal capture on the ledger and on the order', () => {
    const order = attachCapture(newOrder(), 'CAP-123', T0);
    expect(order.paypalCaptureId).toBe('CAP-123');
    const entry = order.ledger.at(-1)!;
    expect(entry.type).toBe('PAYPAL_CAPTURED');
    expect(entry.payload).toMatchObject({ captureId: 'CAP-123' });
    expect(verifyChain(order.ledger).valid).toBe(true);
  });

  it('records the dispute opening and keeps the dispute id on the order', () => {
    const order = markDisputeOpened(
      newOrder(),
      'PP-D-9',
      { reason: 'ITEM_NOT_RECEIVED', amountCents: 13_800, status: 'WAITING_FOR_SELLER_RESPONSE' },
      T0,
    );
    expect(order.disputeId).toBe('PP-D-9');
    const entry = order.ledger.at(-1)!;
    expect(entry.type).toBe('DISPUTE_OPENED');
    expect(entry.payload).toMatchObject({
      disputeId: 'PP-D-9',
      reason: 'ITEM_NOT_RECEIVED',
      amountCents: 13_800,
    });
    expect(verifyChain(order.ledger).valid).toBe(true);
  });
});

describe('factsFor', () => {
  it('reports unknown facts for an order that has not shipped', () => {
    const order = newOrder();
    expect(factsFor(order, T0)).toEqual({
      deliveryStatus: 'UNKNOWN',
      addressMatch: null,
      daysPastEta: null,
    });
    expect(shipmentScenarioOf(order)).toBeNull();
  });

  it('derives facts from the order shipment once it exists', () => {
    const order = newOrder();
    const shipment = ship(order, 'delivered');
    const withShipment = attachShipment(order, shipment, T0);

    expect(factsFor(withShipment, T0).deliveryStatus).toBe('DELIVERED');
    expect(factsFor(withShipment, T0).addressMatch).toBe(true);
    expect(shipmentScenarioOf(withShipment)).toBe('delivered');
  });
});
