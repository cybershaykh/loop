import {
  type Shipment,
  type ShipmentEvent,
  type ShipmentScenario,
  type TrackingNumber,
} from '@loop/shared';

/**
 * Simulated carrier (PRD 4.11).
 *
 * This exists because nothing in the PayPal sandbox produces real carrier
 * tracking data — that was the honest blocker in the original concept (1.2).
 * Rather than fake a webhook and hope, the simulation is explicit: every
 * shipment carries `simulated: true`, the UI says so persistently, and the
 * README says so plainly. The verdict matrix is exercised against these
 * scenarios, which are the ones that actually change a decision.
 *
 * An interface rather than a concrete class, so swapping in a real carrier
 * integration later is a substitution, not a rewrite.
 */
export interface CarrierSimulator {
  /** Creates the shipment record for an order and returns its initial state. */
  create(input: CarrierShipmentRequest): Shipment;
  /** Advances a shipment to its terminal state and returns the new record. */
  advance(shipment: Shipment, now: Date): Shipment;
}

export interface CarrierShipmentRequest {
  readonly orderId: string;
  readonly scenario: ShipmentScenario;
  readonly promisedEta: Date;
  readonly shippedAt: Date;
  /**
   * Whether the carrier's delivery record matched the address on the order.
   * Only meaningful for `delivered`; the mismatch scenario forces this false.
   */
  readonly addressMatch: boolean;
}

const CARRIER = 'Loop Simulated Carrier';

/**
 * Deterministic tracking number. Not random: the same order id always produces
 * the same number, so re-running the demo or a test never produces a diff, and
 * a reviewer can compare two runs line for line.
 */
function trackingNumber(orderId: string): TrackingNumber {
  let h = 0;
  for (const ch of orderId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const digits = (h % 1_000_000_000).toString().padStart(9, '0');
  return `LSC${digits}` as TrackingNumber;
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

function f(
  kind: Shipment['status'],
  occurredAt: Date,
  detail: string,
  location?: string,
): ShipmentEvent {
  const p: ShipmentEvent = {
    occurredAt: occurredAt.toISOString(),
    status: kind,
    detail,
  };
  return location === undefined ? p : { ...p, location };
}

export function createCarrierSimulator(): CarrierSimulator {
  return {
    create(input) {
      const { orderId, scenario, promisedEta, shippedAt, addressMatch } = input;
      const tracking = trackingNumber(orderId);

      const events: ShipmentEvent[] = [
        f('LABEL_CREATED', shippedAt, 'Shipping label created', 'Reno, NV'),
      ];

      let status: Shipment['status'] = 'IN_TRANSIT';
      let deliveredAt: string | null = null;
      let resolvedAddressMatch: boolean | null = null;

      switch (scenario) {
        case 'in_transit': {
          events.push(f('IN_TRANSIT', addDays(shippedAt, 1), 'Departed facility', 'Reno, NV'));
          events.push(f('IN_TRANSIT', addDays(shippedAt, 2), 'Arrived at regional hub', 'Sacramento, CA'));
          break;
        }
        case 'delivered': {
          const at = addDays(shippedAt, 1);
          events.push(f('IN_TRANSIT', at, 'Out for delivery', 'Oakland, CA'));
          events.push(f('DELIVERED', at, 'Delivered, front door', 'Oakland, CA'));
          status = 'DELIVERED';
          deliveredAt = at.toISOString();
          resolvedAddressMatch = addressMatch;
          break;
        }
        case 'address_mismatch': {
          const at = addDays(shippedAt, 1);
          events.push(f('IN_TRANSIT', at, 'Out for delivery', 'Oakland, CA'));
          events.push(
            f('DELIVERED', at, 'Delivered to an address that does not match the order', 'Oakland, CA'),
          );
          status = 'DELIVERED';
          deliveredAt = at.toISOString();
          // The scenario name is the claim; force the mismatch so the matrix
          // row it models is the one it actually exercises.
          resolvedAddressMatch = false;
          break;
        }
        case 'lost': {
          events.push(f('IN_TRANSIT', addDays(shippedAt, 1), 'Departed facility', 'Reno, NV'));
          events.push(
            f('EXCEPTION', addDays(shippedAt, 3), 'No tracking updates since departure', 'Reno, NV'),
          );
          status = 'LOST';
          break;
        }
      }

      return {
        orderId,
        carrier: CARRIER,
        trackingNumber: tracking,
        scenario,
        status,
        promisedEta: promisedEta.toISOString(),
        deliveredAt,
        addressMatch: resolvedAddressMatch,
        events,
        simulated: true,
      };
    },

    advance(shipment, now) {
      // Only in-transit shipments move. Terminal states are terminal, which is
      // what makes the demo reproducible: replaying a shipped order does not
      // change its facts.
      //
      // Advancing also requires a real move forward in time. Without the guard
      // below this is not a pure function of (shipment, now): calling it twice
      // with the same `now` appends a second copy of the same event, so the
      // tracking history grows every time the console or an order-status poll
      // refreshes, and any test asserting on the event list becomes
      // order-dependent.
      if (shipment.scenario !== 'in_transit') return shipment;
      const lastSeen = shipment.events.at(-1);
      if (lastSeen && now.getTime() <= new Date(lastSeen.occurredAt).getTime()) {
        return shipment;
      }

      const past = now.getTime() > new Date(shipment.promisedEta).getTime();
      // A shipment that is already known to be late is not made late again.
      // `create` can emit a DELAYED event up front, and the advance below
      // would otherwise append a second, identical DELAYED scan with nothing
      // but a later timestamp to distinguish it — noise on the tracking
      // history and on the ledger, which reads as two separate delays.
      if (past && shipment.status === 'DELAYED') return shipment;

      const events = [
        ...shipment.events,
        f(
          past ? 'DELAYED' : 'IN_TRANSIT',
          now,
          past ? 'Delayed beyond the promised delivery date' : 'In transit to destination',
          'Sacramento, CA',
        ),
      ];

      return { ...shipment, events, status: past ? 'DELAYED' : shipment.status };
    },
  };
}

/**
 * Delivery facts derived from a shipment, for the policy gate. This is the
 * only place shipment data is converted into gate inputs, so there is exactly
 * one interpretation of "delivered" and "how late" in the system.
 */
export function deriveDeliveryFacts(
  shipment: Shipment,
  now: Date,
): {
  deliveryStatus: 'DELIVERED' | 'IN_TRANSIT' | 'LOST' | 'RETURNED' | 'UNKNOWN';
  addressMatch: boolean | null;
  daysPastEta: number | null;
} {
  const eta = new Date(shipment.promisedEta);
  const daysPastEta = Math.floor((now.getTime() - eta.getTime()) / 86_400_000);

  const deliveryStatus =
    shipment.status === 'DELIVERED'
      ? 'DELIVERED'
      : shipment.status === 'LOST'
        ? 'LOST'
        : shipment.status === 'RETURNED'
          ? 'RETURNED'
          : shipment.status === 'IN_TRANSIT'
            ? 'IN_TRANSIT'
            : 'UNKNOWN';

  return {
    deliveryStatus,
    addressMatch: shipment.addressMatch,
    daysPastEta,
  };
}
