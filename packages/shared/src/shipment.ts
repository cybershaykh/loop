import { z } from 'zod';

/**
 * Carrier scenarios from PRD 4.11. These are SIMULATED — nothing here is real
 * carrier data, and the UI and README say so persistently. This exists because
 * the honest blocker in the original concept was "nothing in the sandbox
 * produces real carrier data" (PRD 1.2).
 */
export const ShipmentScenario = z.enum([
  'delivered',
  'lost',
  'in_transit',
  'address_mismatch',
]);
export type ShipmentScenario = z.infer<typeof ShipmentScenario>;

export const ShipmentEvent = z.object({
  occurredAt: z.string(),
  status: z.string(),
  detail: z.string(),
  location: z.string().optional(),
});
export type ShipmentEvent = z.infer<typeof ShipmentEvent>;

export const Shipment = z.object({
  orderId: z.string(),
  carrier: z.string(),
  trackingNumber: z.string(),
  scenario: ShipmentScenario,
  status: z.string(),
  promisedEta: z.string(),
  deliveredAt: z.string().nullable(),
  /** Whether the delivery address on the shipment matched the order. */
  addressMatch: z.boolean().nullable(),
  events: z.array(ShipmentEvent),
  /** Always true. Any UI rendering shipment data must surface this. */
  simulated: z.literal(true),
});
export type Shipment = z.infer<typeof Shipment>;
