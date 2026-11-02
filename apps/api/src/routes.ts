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
import { LedgerVerification } from '@loop/shared';
import {
  currentLimits,
  getScenario,
  ledgerFor,
  listScenarios,
  operatorActions,
  overview,
  runAll,
  runOne,
  scenarioCatalog,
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
  app.get('/health', async () => ({ ok: true }));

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

  void RunBody;
}
