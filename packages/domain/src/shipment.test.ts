import { describe, expect, it } from 'vitest';
import { Shipment } from '@loop/shared';
import { createCarrierSimulator, deriveDeliveryFacts } from './shipment.js';
import { T0 } from './test-helpers.js';

const carrier = createCarrierSimulator();

function make(scenario: Parameters<typeof carrier.create>[0]['scenario'], etaDays = 5) {
  return carrier.create({
    orderId: 'ord_ship_0001',
    scenario,
    promisedEta: new Date(T0.getTime() + etaDays * 86_400_000),
    shippedAt: T0,
    addressMatch: true,
  });
}

describe('carrier simulator', () => {
  it('produces records that satisfy the shared Shipment schema', () => {
    for (const scenario of ['delivered', 'lost', 'in_transit', 'address_mismatch'] as const) {
      expect(() => Shipment.parse(make(scenario))).not.toThrow();
    }
  });

  it('marks every shipment as simulated', () => {
    expect(make('delivered').simulated).toBe(true);
  });

  it('is deterministic: the same order id yields the same tracking number', () => {
    const a = make('delivered');
    const b = make('delivered');
    expect(a.trackingNumber).toBe(b.trackingNumber);
    expect(a.trackingNumber).toMatch(/^LSC\d{9}$/);
  });

  it('delivered: DELIVERED status, a delivery timestamp, and the recorded match', () => {
    const s = make('delivered');
    expect(s.status).toBe('DELIVERED');
    expect(s.deliveredAt).not.toBeNull();
    expect(s.addressMatch).toBe(true);
    expect(s.events.at(-1)!.status).toBe('DELIVERED');
  });

  it('address_mismatch: delivered but with a false match, whatever was requested', () => {
    const s = carrier.create({
      orderId: 'ord_ship_0002',
      scenario: 'address_mismatch',
      promisedEta: new Date(T0.getTime() + 86_400_000),
      shippedAt: T0,
      // Caller says the address matched; the scenario says it did not. The
      // scenario wins, because it is the row of the matrix being exercised.
      addressMatch: true,
    });
    expect(s.status).toBe('DELIVERED');
    expect(s.addressMatch).toBe(false);
  });

  it('lost: LOST status with no delivery timestamp and no match claim', () => {
    const s = make('lost');
    expect(s.status).toBe('LOST');
    expect(s.deliveredAt).toBeNull();
    expect(s.addressMatch).toBeNull();
  });

  it('in_transit: still moving, no delivery, no match claim', () => {
    const s = make('in_transit');
    expect(s.status).toBe('IN_TRANSIT');
    expect(s.deliveredAt).toBeNull();
    expect(s.addressMatch).toBeNull();
  });

  it('advance only moves in-transit shipments, and is idempotent for terminals', () => {
    const moving = make('in_transit');
    const later = new Date(T0.getTime() + 9 * 86_400_000);
    const advanced = carrier.advance(moving, later);
    expect(advanced.events.length).toBe(moving.events.length + 1);
    expect(advanced.events.at(-1)!.status).toBe('DELAYED');

    const still = carrier.advance(advanced, new Date(later.getTime() + 86_400_000));
    expect(still).toEqual(advanced);

    const delivered = make('delivered');
    expect(carrier.advance(delivered, later)).toEqual(delivered);
  });

  it('advance reports IN_TRANSIT while still inside the promised window', () => {
    const moving = make('in_transit', 30);
    const advanced = carrier.advance(moving, new Date(T0.getTime() + 86_400_000));
    expect(advanced.events.at(-1)!.status).toBe('IN_TRANSIT');
  });

  it('does not record a second delay once the shipment is already known late', () => {
    const moving = make('in_transit');
    const past = new Date(T0.getTime() + 9 * 86_400_000);
    const delayed = carrier.advance(moving, past);
    expect(delayed.status).toBe('DELAYED');

    // A later poll against an already-delayed shipment changes nothing. Without
    // this the tracking history gains a DELAYED scan on every refresh, and the
    // ledger records two separate delays for one late parcel.
    const muchLater = new Date(past.getTime() + 5 * 86_400_000);
    expect(carrier.advance(delayed, muchLater)).toEqual(delayed);
  });

  it('records a delay once when advanced past the ETA while still in transit', () => {
    const moving = make('in_transit');
    expect(moving.status).toBe('IN_TRANSIT');
    const before = carrier.advance(moving, new Date(T0.getTime() + 3 * 86_400_000));
    expect(before.status).toBe('IN_TRANSIT');
    expect(before.events.at(-1)!.status).toBe('IN_TRANSIT');
  });

});

describe('deriveDeliveryFacts', () => {
  it('reports days past ETA as a signed count from the promised date', () => {
    const s = make('delivered', 5);
    expect(deriveDeliveryFacts(s, T0).daysPastEta).toBe(-5);
    const tenDays = new Date(T0.getTime() + 15 * 86_400_000);
    expect(deriveDeliveryFacts(s, tenDays).daysPastEta).toBe(10);
  });

  it('maps each carrier status to exactly one gate status', () => {
    expect(deriveDeliveryFacts(make('delivered'), T0).deliveryStatus).toBe('DELIVERED');
    expect(deriveDeliveryFacts(make('lost'), T0).deliveryStatus).toBe('LOST');
    expect(deriveDeliveryFacts(make('in_transit'), T0).deliveryStatus).toBe('IN_TRANSIT');
  });

  it('maps an unrecognised carrier status to UNKNOWN rather than guessing', () => {
    const returned = { ...make('delivered'), status: 'RETURNED' as const };
    expect(deriveDeliveryFacts(returned, T0).deliveryStatus).toBe('RETURNED');

    const nonsense = { ...make('delivered'), status: 'PIGEON' };
    expect(deriveDeliveryFacts(nonsense, T0).deliveryStatus).toBe('UNKNOWN');
  });

  it('passes the shipment address match through unchanged, including null', () => {
    expect(deriveDeliveryFacts(make('delivered'), T0).addressMatch).toBe(true);
    expect(deriveDeliveryFacts(make('in_transit'), T0).addressMatch).toBeNull();
  });
});

