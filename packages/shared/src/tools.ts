import { z } from 'zod';
import { Cents, Currency } from './money.js';

/**
 * MCP tool I/O contracts (PRD 4.4). These are the single source of truth for
 * the tool surface: the MCP server, the built-in chat and the optional WebMCP
 * layer all bind to these same schemas, which is what makes C7 (agent-surface
 * parity) true by construction rather than by discipline.
 */

export const ProductSummary = z.object({
  sku: z.string(),
  title: z.string(),
  priceCents: Cents,
  currency: Currency,
  image: z.string(),
  inStock: z.boolean(),
  score: z.number(),
  whyMatched: z.string(),
});
export type ProductSummary = z.infer<typeof ProductSummary>;

export const SearchProductsInput = z.object({
  query: z.string().min(1),
  maxPrice: Cents.optional(),
  category: z.string().optional(),
  limit: z.number().int().min(1).max(10).default(5),
});
export type SearchProductsInput = z.infer<typeof SearchProductsInput>;

export const SearchProductsOutput = z.object({
  items: z.array(ProductSummary),
});

export const CartLine = z.object({
  sku: z.string(),
  title: z.string(),
  qty: z.number().int().min(0),
  unitPriceCents: Cents,
  lineTotalCents: Cents,
});
export type CartLine = z.infer<typeof CartLine>;

export const ShippingOption = z.enum(['standard', 'express']);
export type ShippingOption = z.infer<typeof ShippingOption>;

export const Cart = z.object({
  id: z.string(),
  lines: z.array(CartLine),
  subtotalCents: Cents,
  shippingOptions: z.array(ShippingOption),
  shippingOption: ShippingOption.nullable(),
  totalCents: Cents,
  currency: Currency,
});
export type Cart = z.infer<typeof Cart>;

export const CartAddInput = z.object({
  cartId: z.string().optional(),
  sku: z.string(),
  qty: z.number().int().min(1).max(10),
});

export const CartUpdateInput = z.object({
  cartId: z.string(),
  sku: z.string(),
  qty: z.number().int().min(0).max(10),
});

export const CartGetInput = z.object({ cartId: z.string() });

export const CartSetShippingOptionInput = z.object({
  cartId: z.string(),
  option: ShippingOption,
});

export const CheckoutStartInput = z.object({ cartId: z.string() });

/**
 * `checkoutUrl`/`sessionId` are signed and expiring (C3). The chat embeds the
 * Fastlane step inline from this session rather than navigating away.
 */
export const CheckoutSummary = z.object({
  lines: z.array(CartLine),
  totalCents: Cents,
  currency: Currency,
  estimatedDelivery: z.string(),
});

export const CheckoutSession = z.object({
  checkoutUrl: z.string(),
  sessionId: z.string(),
  expiresAt: z.string(),
  summary: CheckoutSummary,
});
export type CheckoutSession = z.infer<typeof CheckoutSession>;

export const OrderStatusInput = z.object({ orderId: z.string() });

export const OrderStatusOutput = z.object({
  orderId: z.string(),
  status: z.string(),
  totalCents: Cents,
  currency: Currency,
  estimatedDelivery: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  trackingUrl: z.string().nullable(),
});
export type OrderStatusOutput = z.infer<typeof OrderStatusOutput>;

export const CheckoutConfirmInput = z.object({
  sessionId: z.string(),
  paymentToken: z.string(),
  buyerEmail: z.string().email(),
  shippingAddress: z.object({
    recipientName: z.string(),
    street: z.string(),
    city: z.string(),
    state: z.string(),
    postalCode: z.string(),
    country: z.string(),
  }),
  displaySnapshot: z.unknown().optional(),
});
export type CheckoutConfirmInput = z.infer<typeof CheckoutConfirmInput>;

export const CheckoutConfirmOutput = z.object({
  orderId: z.string(),
  status: z.literal('PAID'),
  totalCents: Cents,
  currency: Currency,
  captureId: z.string(),
  trackingNumber: z.string(),
  trackingUrl: z.string(),
  estimatedDelivery: z.string(),
  ledgerEntriesCount: z.number().int().nonnegative(),
});
export type CheckoutConfirmOutput = z.infer<typeof CheckoutConfirmOutput>;
