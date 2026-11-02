import {
  type CartLine,
  type OrderId,
  type ShipmentScenario,
} from '@loop/shared';
import { createCarrierSimulator, type CarrierSimulator } from './shipment.js';
import { createOrder, type Order } from './order.js';
import { fixedClock } from './clock.js';

/**
 * Shared fixtures for the domain tests.
 *
 * Everything here is deterministic: fixed clock, deterministic tracking
 * numbers, no randomness. Two runs of the suite produce identical ledgers,
 * which is what lets a test assert on a specific hash or a specific sequence.
 */
export const T0 = new Date('2026-03-01T12:00:00.000Z');

export function lines(): readonly CartLine[] {
  return [
    {
      sku: 'SKU-LAMP',
      title: 'Arc Floor Lamp',
      qty: 1,
      unitPriceCents: 12_900,
      lineTotalCents: 12_900,
    },
  ];
}

export function newOrder(id = 'ord_test_0001'): Order {
  return createOrder({
    id: id as OrderId,
    buyerEmailHash: 'a'.repeat(64),
    lines: lines(),
    shippingCents: 900,
    currency: 'USD',
    shippingAddressRef: 'addr_ref_1',
    now: T0,
  });
}

export function carrier(): CarrierSimulator {
  return createCarrierSimulator();
}

/** A shipment for `order` in the given scenario, at the fixed clock's day 0. */
export function ship(order: Order, scenario: ShipmentScenario, etaDays = 5) {
  const eta = new Date(T0.getTime() + etaDays * 86_400_000);
  return carrier().create({
    orderId: order.id,
    scenario,
    promisedEta: eta,
    shippedAt: T0,
    addressMatch: true,
  });
}

export { fixedClock };
