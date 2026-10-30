import { z } from 'zod';

/**
 * Identifiers are branded so a dispute id can never be passed where an order id
 * is expected. These are cheap at runtime (plain strings) and catch real bugs at
 * compile time.
 */
const brand = <T extends string>(name: T) =>
  z.string().min(1).brand(name);

export const OrderId = brand('OrderId');
export type OrderId = z.infer<typeof OrderId>;

export const CartId = brand('CartId');
export type CartId = z.infer<typeof CartId>;

export const Sku = brand('Sku');
export type Sku = z.infer<typeof Sku>;

export const DisputeId = brand('DisputeId');
export type DisputeId = z.infer<typeof DisputeId>;

export const CheckoutSessionId = brand('CheckoutSessionId');
export type CheckoutSessionId = z.infer<typeof CheckoutSessionId>;

export const TrackingNumber = brand('TrackingNumber');
export type TrackingNumber = z.infer<typeof TrackingNumber>;
