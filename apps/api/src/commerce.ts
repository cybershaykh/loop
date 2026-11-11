import { randomUUID, createHash } from 'node:crypto';
import type {
  Cart,
  CartLine,
  CheckoutSession,
  OrderStatusOutput,
  ShippingOption,
  OrderId,
} from '@loop/shared';
import {
  createOrder,
  appendLedger,
  attachCapture,
  attachShipment,
  recordCarrierEvent,
  createCarrierSimulator,
  type Order,
} from '@loop/domain';
import { PayPalClient } from '@loop/paypal';
import { getCatalogProduct } from './catalog.js';

interface CheckoutSessionRecord {
  readonly sessionId: string;
  readonly cart: Cart;
  readonly checkoutUrl: string;
  readonly expiresAt: Date;
}

const carts = new Map<string, Cart>();
const checkoutSessions = new Map<string, CheckoutSessionRecord>();
const liveOrders = new Map<string, Order>();

const STANDARD_SHIPPING_CENTS = 900;
const EXPRESS_SHIPPING_CENTS = 1_900;

function recalculateCart(cart: Cart): Cart {
  const subtotalCents = cart.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const shippingCents =
    cart.shippingOption === 'express'
      ? EXPRESS_SHIPPING_CENTS
      : cart.shippingOption === 'standard'
      ? STANDARD_SHIPPING_CENTS
      : 0;

  return {
    ...cart,
    subtotalCents,
    totalCents: subtotalCents + shippingCents,
  };
}

export function cartGet(cartId: string): Cart {
  const existing = carts.get(cartId);
  if (existing) return existing;

  const newCart: Cart = {
    id: cartId,
    lines: [],
    subtotalCents: 0,
    shippingOptions: ['standard', 'express'],
    shippingOption: 'standard',
    totalCents: STANDARD_SHIPPING_CENTS,
    currency: 'USD',
  };
  carts.set(cartId, newCart);
  return newCart;
}

export function cartAdd(input: { cartId?: string; sku: string; qty: number }): Cart {
  const cartId = input.cartId ?? `cart_${randomUUID().slice(0, 8)}`;
  const cart = cartGet(cartId);

  const product = getCatalogProduct(input.sku);
  if (!product) {
    throw new Error(`Product not found for SKU: ${input.sku}`);
  }

  const existingLineIndex = cart.lines.findIndex((l) => l.sku === input.sku);
  let updatedLines: CartLine[];

  if (existingLineIndex >= 0) {
    const existing = cart.lines[existingLineIndex]!;
    const newQty = Math.min(10, existing.qty + input.qty);
    const updatedLine: CartLine = {
      ...existing,
      qty: newQty,
      lineTotalCents: newQty * existing.unitPriceCents,
    };
    updatedLines = cart.lines.map((l, i) => (i === existingLineIndex ? updatedLine : l));
  } else {
    const newLine: CartLine = {
      sku: product.sku,
      title: product.title,
      qty: input.qty,
      unitPriceCents: product.priceCents,
      lineTotalCents: input.qty * product.priceCents,
    };
    updatedLines = [...cart.lines, newLine];
  }

  const updatedCart = recalculateCart({ ...cart, lines: updatedLines });
  carts.set(cartId, updatedCart);
  return updatedCart;
}

export function cartUpdate(input: { cartId: string; sku: string; qty: number }): Cart {
  const cart = cartGet(input.cartId);
  let updatedLines: CartLine[];

  if (input.qty <= 0) {
    updatedLines = cart.lines.filter((l) => l.sku !== input.sku);
  } else {
    updatedLines = cart.lines.map((line) => {
      if (line.sku !== input.sku) return line;
      return {
        ...line,
        qty: input.qty,
        lineTotalCents: input.qty * line.unitPriceCents,
      };
    });
  }

  const updatedCart = recalculateCart({ ...cart, lines: updatedLines });
  carts.set(input.cartId, updatedCart);
  return updatedCart;
}

export function cartSetShippingOption(input: { cartId: string; option: ShippingOption }): Cart {
  const cart = cartGet(input.cartId);
  const updatedCart = recalculateCart({ ...cart, shippingOption: input.option });
  carts.set(input.cartId, updatedCart);
  return updatedCart;
}

export function checkoutStart(input: { cartId: string }): CheckoutSession {
  const cart = cartGet(input.cartId);
  if (cart.lines.length === 0) {
    throw new Error('Cannot start checkout with an empty cart');
  }

  const sessionId = `cs_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins expiry (PRD 4.6)
  const checkoutUrl = `/checkout/${sessionId}`;

  const eta = cart.shippingOption === 'express' ? '1-2 business days' : '3-5 business days';

  const sessionRecord: CheckoutSessionRecord = {
    sessionId,
    cart,
    checkoutUrl,
    expiresAt,
  };
  checkoutSessions.set(sessionId, sessionRecord);

  return {
    sessionId,
    checkoutUrl,
    expiresAt: expiresAt.toISOString(),
    summary: {
      lines: cart.lines,
      totalCents: cart.totalCents,
      currency: cart.currency,
      estimatedDelivery: eta,
    },
  };
}

export interface CheckoutConfirmInput {
  readonly sessionId: string;
  readonly paymentToken: string;
  /** Real PayPal order id created by the JS SDK (approve→capture flow). */
  readonly paypalOrderId?: string;
  readonly buyerEmail: string;
  readonly shippingAddress: {
    readonly recipientName: string;
    readonly street: string;
    readonly city: string;
    readonly state: string;
    readonly postalCode: string;
    readonly country: string;
  };
  readonly displaySnapshot?: unknown;
}

export interface CheckoutConfirmOutput {
  readonly orderId: string;
  readonly status: 'PAID';
  readonly totalCents: number;
  readonly currency: string;
  readonly captureId: string;
  readonly trackingNumber: string;
  readonly trackingUrl: string;
  readonly estimatedDelivery: string;
  readonly ledgerEntriesCount: number;
}

export async function checkoutConfirm(input: CheckoutConfirmInput): Promise<CheckoutConfirmOutput> {
  const session = checkoutSessions.get(input.sessionId);
  if (!session) {
    throw new Error(`Checkout session ${input.sessionId} not found or expired`);
  }
  if (new Date() > session.expiresAt) {
    throw new Error(`Checkout session ${input.sessionId} has expired`);
  }

  const now = new Date();
  const orderId = `ord_${randomUUID().slice(0, 10)}` as OrderId;

  // Hash buyer email (PRD 4.7: Store only a hash of the buyer email)
  const buyerEmailHash = createHash('sha256').update(input.buyerEmail.toLowerCase().trim()).digest('hex');

  // Address ref hash (PRD 4.7)
  const addressString = `${input.shippingAddress.street}, ${input.shippingAddress.city}, ${input.shippingAddress.state} ${input.shippingAddress.postalCode}`;
  const shippingAddressRef = `addr_${createHash('sha256').update(addressString).digest('hex').slice(0, 16)}`;

  const shippingCents =
    session.cart.shippingOption === 'express' ? EXPRESS_SHIPPING_CENTS : STANDARD_SHIPPING_CENTS;

  // 1. ORDER_CREATED
  let order = createOrder({
    id: orderId,
    buyerEmailHash,
    lines: session.cart.lines,
    shippingCents,
    currency: session.cart.currency,
    shippingAddressRef,
    now,
  });

  // 2. LISTING_SHOWN for each line
  for (const line of session.cart.lines) {
    order = appendLedger(
      order,
      'LISTING_SHOWN',
      {
        sku: line.sku,
        title: line.title,
        priceCents: line.unitPriceCents,
        channel: 'chat_storefront',
      },
      now,
    );
  }

  // 3. CONSENT_GIVEN: captures the exact displayed cart snapshot and Fastlane agreement
  order = appendLedger(
    order,
    'CONSENT_GIVEN',
    {
      scope: 'purchase',
      channel: 'fastlane_inline',
      snapshot: input.displaySnapshot ?? {
        lines: session.cart.lines,
        totalCents: session.cart.totalCents,
      },
      paymentTokenRef: input.paymentToken.slice(0, 12) + '...',
    },
    now,
  );

  // 4. PAYPAL_CAPTURED: real Orders v2 when credentials are set, else simulated.
  // Sandbox: the JS SDK creates + buyer-approves the order, then we capture it
  // here with the approved paypalOrderId (no vault token needed). Direct
  // vault-token captures still work via paymentSourceId.
  const paypal = new PayPalClient();
  let captureId: string;
  if (paypal.isMockMode) {
    captureId = `CAP_${orderId}`;
  } else if (input.paypalOrderId) {
    const captured = await paypal.captureOrder({
      paypalOrderId: input.paypalOrderId,
    });
    captureId = captured.captureId;
  } else {
    const created = await paypal.createOrder({
      amountCents: order.totalCents,
      currency: order.currency,
      description: `Loop order ${orderId}`,
      customId: orderId,
    });
    const captured = await paypal.captureOrder({
      paypalOrderId: created.paypalOrderId,
      paymentSourceId: input.paymentToken,
    });
    captureId = captured.captureId;
  }
  order = attachCapture(order, captureId, now);

  // 5. SHIPPED: simulated carrier tracking attached
  const carrier = createCarrierSimulator();
  const etaDays = session.cart.shippingOption === 'express' ? 2 : 4;
  const promisedEta = new Date(now.getTime() + etaDays * 86_400_000);

  const shipment = carrier.create({
    orderId,
    scenario: 'delivered',
    promisedEta,
    shippedAt: now,
    addressMatch: true,
  });

  order = attachShipment(order, shipment, now);

  // Record initial carrier events
  for (const event of shipment.events) {
    order = recordCarrierEvent(order, event, shipment, now);
  }

  liveOrders.set(orderId, order);

  return {
    orderId,
    status: 'PAID',
    totalCents: order.totalCents,
    currency: order.currency,
    captureId,
    trackingNumber: shipment.trackingNumber,
    trackingUrl: `/sim/carrier/track/${shipment.trackingNumber}`,
    estimatedDelivery: promisedEta.toISOString().split('T')[0] ?? 'within 4 days',
    ledgerEntriesCount: order.ledger.length,
  };
}

export function orderStatus(input: { orderId: string }): OrderStatusOutput {
  const order = liveOrders.get(input.orderId);
  if (!order) {
    throw new Error(`Order ${input.orderId} not found`);
  }

  return {
    orderId: order.id,
    status: order.shipment?.status ?? 'PROCESSING',
    totalCents: order.totalCents,
    currency: order.currency,
    estimatedDelivery: order.shipment?.promisedEta.split('T')[0] ?? null,
    trackingNumber: order.shipment?.trackingNumber ?? null,
    trackingUrl: order.shipment ? `/sim/carrier/track/${order.shipment.trackingNumber}` : null,
  };
}

export function getOrder(orderId: string): Order | null {
  return liveOrders.get(orderId) ?? null;
}

export function listLiveOrders(): readonly Order[] {
  return Array.from(liveOrders.values());
}
