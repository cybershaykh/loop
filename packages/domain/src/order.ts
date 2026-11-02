import { buildEntry } from '@loop/ledger';
import {
  type CartLine,
  type LedgerEntry,
  type LedgerEntryType,
  type OrderId,
  type Shipment,
  type ShipmentScenario,
} from '@loop/shared';
import { deriveDeliveryFacts } from './shipment.js';

/**
 * The order aggregate (PRD 4.3).
 *
 * The ledger is not a log the order writes alongside its state; it IS the
 * state. Every mutation appends an entry and the entry is what a later reader
 * trusts, so there is no path that changes an order without leaving evidence.
 *
 * Appends go through `appendLedger`, which is deliberately the only writer.
 * Keeping seq assignment and hash linking in one place is what makes the chain
 * unbroken by construction rather than by discipline.
 */
export interface Order {
  readonly id: OrderId;
  readonly buyerEmailHash: string;
  readonly lines: readonly CartLine[];
  readonly subtotalCents: number;
  readonly shippingCents: number;
  readonly totalCents: number;
  readonly currency: string;
  readonly shippingAddressRef: string;
  readonly createdAt: string;
  readonly ledger: readonly LedgerEntry[];
  shipment: Shipment | null;
  paypalCaptureId: string | null;
  disputeId: string | null;
}

export interface CreateOrderInput {
  readonly id: OrderId;
  readonly buyerEmailHash: string;
  readonly lines: readonly CartLine[];
  readonly shippingCents: number;
  readonly currency: string;
  readonly shippingAddressRef: string;
  readonly now: Date;
}

export function createOrder(input: CreateOrderInput): Order {
  const subtotalCents = input.lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
  const order: Order = {
    id: input.id,
    buyerEmailHash: input.buyerEmailHash,
    lines: input.lines,
    subtotalCents,
    shippingCents: input.shippingCents,
    totalCents: subtotalCents + input.shippingCents,
    currency: input.currency,
    shippingAddressRef: input.shippingAddressRef,
    createdAt: input.now.toISOString(),
    ledger: [],
    shipment: null,
    paypalCaptureId: null,
    disputeId: null,
  };
  return appendLedger(order, 'ORDER_CREATED', {
    lineCount: input.lines.length,
    totalCents: order.totalCents,
    currency: order.currency,
  }, input.now);
}

/**
 * The single ledger writer. `seq` is assigned from chain length and the hash
 * links to the tip, so callers cannot create a gap or a fork by passing a seq.
 */
export function appendLedger(
  order: Order,
  type: LedgerEntryType,
  payload: unknown,
  now: Date,
): Order {
  const entry = buildEntry(
    { orderId: order.id, type, payload, createdAt: now.toISOString() },
    order.ledger,
  );
  return { ...order, ledger: [...order.ledger, entry] };
}

/** Records the simulated shipment and its initial carrier events. */
export function attachShipment(order: Order, shipment: Shipment, now: Date): Order {
  const shipped = appendLedger(order, 'SHIPPED', {
    carrier: shipment.carrier,
    trackingNumber: shipment.trackingNumber,
    scenario: shipment.scenario,
    promisedEta: shipment.promisedEta,
    simulated: true,
  }, now);
  return { ...shipped, shipment };
}

/**
 * Records a carrier event on the ledger. Delivered events also record the
 * address match, because that flag is what the verdict matrix reads later and
 * it must be evidenced at the time it was observed, not looked up on demand.
 */
export function recordCarrierEvent(
  order: Order,
  event: { occurredAt: string; status: string; detail: string },
  shipment: Shipment,
  now: Date,
): Order {
  const withEvent = appendLedger(order, 'CARRIER_EVENT', {
    occurredAt: event.occurredAt,
    status: event.status,
    detail: event.detail,
    simulated: true,
  }, now);

  const next = { ...withEvent, shipment };

  if (event.status === 'DELIVERED') {
    return appendLedger(next, 'DELIVERED', {
      deliveredAt: shipment.deliveredAt,
      addressMatch: shipment.addressMatch,
      simulated: true,
    }, now);
  }
  return next;
}

export function attachCapture(order: Order, captureId: string, now: Date): Order {
  const captured = appendLedger(order, 'PAYPAL_CAPTURED', { captureId }, now);
  return { ...captured, paypalCaptureId: captureId };
}

export function markDisputeOpened(
  order: Order,
  disputeId: string,
  detail: { reason: string; amountCents: number; status: string },
  now: Date,
): Order {
  const opened = appendLedger(order, 'DISPUTE_OPENED', { disputeId, ...detail }, now);
  return { ...opened, disputeId };
}

/** Delivery facts for the policy gate, read from the order's own shipment. */
export function factsFor(order: Order, now: Date) {
  if (!order.shipment) {
    return { deliveryStatus: 'UNKNOWN' as const, addressMatch: null, daysPastEta: null };
  }
  return deriveDeliveryFacts(order.shipment, now);
}

export function shipmentScenarioOf(order: Order): ShipmentScenario | null {
  return order.shipment?.scenario ?? null;
}
