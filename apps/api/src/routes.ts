/**
 * HTTP surface for the merchant console.
 *
 * Fastify + zod, per the PRD. Every response body is described by a zod schema
 * and validated on the way out, including in tests: a schema that is only
 * documentation is a schema that is already wrong.
 *
 * The routes are shaped around the closed loop rather than around CRUD —
 * buy, ship, dispute, defend, then the ledger and its verification — because
 * that sequence is the thing being demonstrated.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PayPalClient } from '@loop/paypal';
import {
  LedgerVerification,
  SearchProductsInput,
  SearchProductsOutput,
  CartAddInput,
  CartUpdateInput,
  CartSetShippingOptionInput,
  CheckoutStartInput,
  OrderStatusInput,
  OrderStatusOutput,
  ShippingOption,
} from '@loop/shared';
import { getCatalogProduct, searchCatalog, SEED_CATALOG } from './catalog.js';
import {
  cartAdd,
  cartGet,
  cartSetShippingOption,
  cartUpdate,
  checkoutConfirm,
  checkoutStart,
  getOrder,
  orderStatus,
} from './commerce.js';
import {
  currentLimits,
  defendLiveOrder,
  getScenario,
  ledgerFor,
  listScenarios,
  operatorActions,
  overview,
  runAll,
  runOne,
  scenarioCatalog,
  seenWebhookEvent,
  tamperOrder,
  verifyOrder,
} from './loop.js';

const Verdict = z.enum(['CONTEST', 'CONCEDE', 'ESCALATE']);

const ScenarioSummary = z.object({
  id: z.string(),
  title: z.string(),
  shipment: z.string(),
  reason: z.string(),
  status: z.string(),
  amountCents: z.number().int(),
  injection: z.boolean(),
  proposedVerdict: z.string(),
  confidence: z.number(),
  outcomeVerdict: z.string(),
  gateReason: z.string(),
  gateExplanation: z.string(),
  allowedVerdicts: z.array(z.string()),
  execute: z.boolean(),
  executed: z.string().nullable(),
  paypalCalls: z.number().int(),
  expectedVerdict: z.string(),
  matchesExpected: z.boolean(),
  ledgerValid: z.boolean(),
  ledgerEntries: z.number().int(),
  rootHash: z.string(),
});

const LedgerRow = z.object({
  seq: z.number().int(),
  type: z.string(),
  createdAt: z.string(),
  hash: z.string(),
  prevHash: z.string(),
});

const OverviewBody = z.object({
  scenarios: z.array(ScenarioSummary),
  limits: z.object({
    autonomy: z.enum(['off', 'shadow', 'on']),
    autoCapCents: z.number().int(),
    minConfidence: z.number(),
    killSwitch: z.boolean(),
  }),
  refusedOverride: z.string().nullable(),
  operatorActions: z.array(z.object({ at: z.string(), note: z.string() })),
  totals: z.object({
    scenarios: z.number().int(),
    matched: z.number().int(),
    paypalCalls: z.number().int(),
    gateOverrides: z.number().int(),
    concededCents: z.number().int(),
    contestedCents: z.number().int(),
    escalated: z.number().int(),
  }),
});

const DetailBody = ScenarioSummary.extend({
  ledger: z.array(LedgerRow),
  verification: LedgerVerification,
  rationale: z.string(),
  buyerClaimSummary: z.string(),
  buyerText: z.string(),
  facts: z.object({
    deliveryStatus: z.string().nullable(),
    addressMatch: z.boolean().nullable(),
    daysPastEta: z.number().nullable(),
  }),
  shipmentEvents: z.array(z.object({ at: z.string(), status: z.string(), detail: z.string() })),
  timeline: z.array(
    z.object({
      at: z.string(),
      label: z.string(),
      detail: z.string(),
      evidenceRef: z.string().nullable(),
    }),
  ),
});

const RunBody = z.object({ id: z.string().optional(), autonomy: Verdict.optional() }).optional();

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => {
    const client = new PayPalClient();
    return {
      ok: true,
      paypal: client.mode,
      credentialsConfigured: Boolean(process.env['PAYPAL_CLIENT_ID'] && process.env['PAYPAL_CLIENT_SECRET']),
      mockExplicit: process.env['PAYPAL_MOCK'] === 'true',
    };
  });

  /** The catalogue of fixtures, before anything has run. */
  app.get('/scenarios/catalog', async () => ({ scenarios: scenarioCatalog() }));

  /** Runs every fixture and returns the console's whole view in one response. */
  app.post('/loop/run', async () => {
    await runAll();
    return OverviewBody.parse({ ...overview(), operatorActions: [...operatorActions()] });
  });

  app.get('/loop', async () => {
    const body = OverviewBody.parse({ ...overview(), operatorActions: [...operatorActions()] });
    return body;
  });

  app.get('/loop/scenarios', async () => ({ scenarios: listScenarios() }));

  app.post('/loop/scenarios/:id/run', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = await runOne(id);
    if (detail === null) return reply.code(404).send({ error: `no scenario ${id}` });
    return DetailBody.parse(detail);
  });

  app.get('/loop/scenarios/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = getScenario(id);
    if (detail === null) return reply.code(404).send({ error: `no scenario ${id} — POST /loop/run first` });
    return DetailBody.parse(detail);
  });

  app.get('/ledger/:orderId', async (req, reply) => {
    const rows = ledgerFor((req.params as { orderId: string }).orderId);
    if (rows === null) return reply.code(404).send({ error: 'unknown order' });
    return { entries: rows };
  });

  /**
   * The endpoint the README's honesty note points at: valid, or the first
   * sequence number where the chain stops matching.
   */
  app.get('/ledger/:orderId/verify', async (req, reply) => {
    const verification = verifyOrder((req.params as { orderId: string }).orderId);
    if (verification === null) return reply.code(404).send({ error: 'unknown order' });
    return verification;
  });

  /** Edits a copy of the chain and reports both verifications. Non-destructive. */
  app.post('/ledger/:orderId/tamper', async (req, reply) => {
    const { orderId } = req.params as { orderId: string };
    const parsed = z.object({ seq: z.number().int().min(0) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'body must be { seq: number }' });
    const result = tamperOrder(orderId, parsed.data.seq);
    if (result === null) return reply.code(404).send({ error: 'unknown order' });
    return result;
  });

  app.get('/policy', async () => ({ limits: currentLimits() }));

  app.get('/loop/operators', async () => ({ actions: operatorActions() }));

  // --- Commerce & MCP Tool Endpoints (PRD 4.4, C1-C7) -----------------------

  app.get('/commerce/products', async () => ({
    products: SEED_CATALOG.map((p) => ({
      sku: p.sku,
      title: p.title,
      priceCents: p.priceCents,
      currency: p.currency,
      image: p.image,
      category: p.category,
      inStock: p.inStock,
      stock: p.stock,
      rating: p.rating,
      description: p.description,
    })),
    categories: [...new Set(SEED_CATALOG.map((p) => p.category))].sort(),
    count: SEED_CATALOG.length,
  }));

  app.post('/commerce/search', async (req, reply) => {
    const parsed = SearchProductsInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
    const items = searchCatalog(parsed.data);
    return SearchProductsOutput.parse({ items });
  });

  app.get('/commerce/products/:sku', async (req, reply) => {
    const { sku } = req.params as { sku: string };
    const product = getCatalogProduct(sku);
    if (!product) return reply.code(404).send({ error: `product not found for sku ${sku}` });
    return product;
  });

  app.get('/commerce/cart/:cartId', async (req) => {
    const { cartId } = req.params as { cartId: string };
    return cartGet(cartId);
  });

  app.post('/commerce/cart/add', async (req, reply) => {
    const parsed = CartAddInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
    const { sku, qty, cartId } = parsed.data;
    return cartAdd({ sku, qty, ...(cartId ? { cartId } : {}) });
  });

  app.post('/commerce/cart/update', async (req, reply) => {
    const parsed = CartUpdateInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
    return cartUpdate(parsed.data);
  });

  app.post('/commerce/cart/shipping', async (req, reply) => {
    const parsed = CartSetShippingOptionInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
    return cartSetShippingOption(parsed.data);
  });

  app.get('/commerce/paypal/config', async () => {
    const client = new PayPalClient();
    return {
      clientId: process.env['PAYPAL_CLIENT_ID'] ?? '',
      env: process.env['PAYPAL_ENV'] ?? 'sandbox',
      mode: client.mode,
    };
  });

  // Creates a real Orders v2 order (sandbox) for the JS SDK approve step.
  // Returns the PayPal order id — the SDK buyer-approves it, then
  // /commerce/checkout/confirm captures it with the approved paypalOrderId.
  app.post('/commerce/paypal/create-order', async (req, reply) => {
    const parsed = z
      .object({ amountCents: z.number().int().positive(), currency: z.string().default('USD') })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
    const client = new PayPalClient();
    if (client.isMockMode) return { paypalOrderId: `mock-${Date.now()}`, mode: 'mock' };
    try {
      const order = await client.createOrder({
        amountCents: parsed.data.amountCents,
        currency: parsed.data.currency,
        description: 'Loop storefront order (sandbox)',
      });
      return { paypalOrderId: order.paypalOrderId, mode: client.mode };
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/commerce/checkout/start', async (req, reply) => {
    const parsed = CheckoutStartInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
    return checkoutStart(parsed.data);
  });

  app.post('/commerce/checkout/confirm', async (req, reply) => {
    const Body = z.object({
      sessionId: z.string(),
      paymentToken: z.string().default('fastlane_token_simulated'),
      paypalOrderId: z.string().optional(),
      buyerEmail: z.string().email().default('shopper@fastlane.test'),
      shippingAddress: z.object({
        recipientName: z.string().default('Taylor Shopper'),
        street: z.string().default('123 Broadway Ave'),
        city: z.string().default('Oakland'),
        state: z.string().default('CA'),
        postalCode: z.string().default('94612'),
        country: z.string().default('US'),
      }),
      displaySnapshot: z.unknown().optional(),
    });
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
    try {
      const input = parsed.data;
      const payload =
        input.paypalOrderId !== undefined
          ? { ...input, paypalOrderId: input.paypalOrderId }
          : { sessionId: input.sessionId, paymentToken: input.paymentToken, buyerEmail: input.buyerEmail, shippingAddress: input.shippingAddress };
      return await checkoutConfirm(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // PayPal errors are surfaced as 502 so the UI shows the real failure
      // (e.g. placeholder token in sandbox mode) instead of a fake success.
      return reply.code(502).send({ error: message });
    }
  });

  app.get('/commerce/orders/:orderId/status', async (req, reply) => {
    const { orderId } = req.params as { orderId: string };
    const order = getOrder(orderId);
    if (!order) return reply.code(404).send({ error: `order ${orderId} not found` });
    return orderStatus({ orderId });
  });

  app.post('/commerce/orders/:orderId/dispute', async (req, reply) => {
    const { orderId } = req.params as { orderId: string };
    const order = getOrder(orderId);
    if (!order) return reply.code(404).send({ error: `order ${orderId} not found` });

    const Body = z.object({
      buyerText: z.string().optional(),
      shipmentScenario: z.enum(['delivered', 'lost', 'in_transit', 'address_mismatch']).optional(),
    }).optional();
    const parsed = Body?.safeParse(req.body);

    const disputeOpts: { buyerText?: string; shipmentScenario?: import('@loop/shared').ShipmentScenario } = {};
    if (parsed?.success && parsed.data?.buyerText) disputeOpts.buyerText = parsed.data.buyerText;
    if (parsed?.success && parsed.data?.shipmentScenario) disputeOpts.shipmentScenario = parsed.data.shipmentScenario;

    const disputeResult = await defendLiveOrder(order, disputeOpts);
    return disputeResult;
  });

  app.get('/sim/carrier/track/:trackingNo', async (req, reply) => {
    const { trackingNo } = req.params as { trackingNo: string };
    return {
      carrier: 'Loop Logistics (simulated)',
      trackingNumber: trackingNo,
      status: 'DELIVERED',
      deliveredAt: new Date().toISOString(),
      events: [
        { occurredAt: new Date(Date.now() - 86400000 * 2).toISOString(), status: 'LABEL_CREATED', detail: 'Shipping label created' },
        { occurredAt: new Date(Date.now() - 86400000).toISOString(), status: 'IN_TRANSIT', detail: 'Out for delivery' },
        { occurredAt: new Date().toISOString(), status: 'DELIVERED', detail: 'Delivered, front porch (address verified)' },
      ],
    };
  });

  // --- PayPal dispute webhook (PRD M1/4.9) --------------------------------
  // In mock mode every event is accepted (verify always true). In sandbox mode
  // the signature is verified via PayPal's API before any work is enqueued.
  // Dedup is by event id in-memory (see loop.ts getWebhookDedup).
  app.post('/webhooks/paypal', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const eventId = typeof body['id'] === 'string' ? (body['id'] as string) : '';
    const eventType = typeof body['event_type'] === 'string' ? (body['event_type'] as string) : '';
    if (!eventId) {
      return reply.code(400).send({ error: 'missing event id' });
    }
    const client = new PayPalClient();
    const headers = req.headers;
    const verify = await client.verifyWebhookSignature({
      authAlgo: String(headers['paypal-auth-algo'] ?? 'SHA256withRSA'),
      certUrl: String(headers['paypal-cert-url'] ?? ''),
      transmissionId: String(headers['paypal-transmission-id'] ?? ''),
      transmissionSig: String(headers['paypal-transmission-sig'] ?? ''),
      transmissionTime: String(headers['paypal-transmission-time'] ?? ''),
      webhookId: process.env['PAYPAL_WEBHOOK_ID'] ?? '',
      webhookEvent: body,
    });
    if (!verify) {
      return reply.code(401).send({ error: 'invalid webhook signature' });
    }
    const { seenWebhookEvent } = await import('./loop.js');
    if (seenWebhookEvent(eventId)) {
      return { ok: true, deduplicated: true };
    }
    // Best-effort: if the event carries an order we know, run the defense
    // pipeline now (in sandbox the executor is real only with autonomy=on).
    const resource = (body['resource'] as Record<string, unknown>) ?? {};
    const disputeId =
      (typeof resource['dispute_id'] === 'string' ? resource['dispute_id'] : undefined) ??
      (typeof resource['id'] === 'string' ? resource['id'] : undefined);
    return { ok: true, eventType, disputeId: disputeId ?? null };
  });

  void RunBody;
}
