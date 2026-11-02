/**
 * The Loop service: one scenario, run end to end.
 *
 * This is the single code path behind `pnpm demo`, `pnpm eval` and the merchant
 * console. It exists so those three cannot drift: the console showing a verdict
 * the CLI would not print would make the console worthless as evidence.
 *
 * Everything here is pure with respect to the outside world. The assessor and
 * the executor are injected, so the same scenario runs against a deterministic
 * stand-in (no keys, no network) or a real model and the real PayPal SDK,
 * without this file changing.
 */
import { verifyChain } from '@loop/ledger';
import type { GateFacts, GateResult } from '@loop/policy';
import type {
  CartLine,
  Decision,
  DefenseScenario,
  LedgerVerification,
  OrderId,
  Shipment as ShipmentRecord,
} from '@loop/shared';
import type { Assessor } from './assessor.js';
import {
  runDefense,
  type DefenseLimits,
  type DefenseOutcome,
  type DisputeExecutor,
  type ExecuteResult,
  type ExecutionPacket,
} from './defense.js';
import { fixedClock } from './clock.js';
import {
  appendLedger,
  attachCapture,
  attachShipment,
  createOrder,
  factsFor,
  markDisputeOpened,
  recordCarrierEvent,
  type Order,
} from './order.js';
import { createCarrierSimulator } from './shipment.js';

/** What a completed run produced. The console and the CLI read this same shape. */
export interface ScenarioRun {
  readonly scenario: DefenseScenario;
  readonly order: Order;
  readonly outcome: DefenseOutcome;
  readonly shipment: ShipmentRecord;
  readonly amountCents: number;
  /** The established facts the gate was given. Read by the console; never recomputed. */
  readonly facts: GateFacts;
  readonly executorCalls: readonly string[];
  readonly verification: LedgerVerification;
  /** The verdict the gate decided, which is what actually happens. */
  readonly outcomeVerdict: Decision['verdict'];
  readonly didExecute: boolean;
  readonly matchesExpected: boolean;
}

const SHIPPING_CENTS = 900;

/** Deterministic clock start, so two runs of the same scenario are comparable line for line. */
export const SCENARIO_EPOCH = new Date('2026-03-01T12:00:00.000Z');

/**
 * Whether this run is asserting the fixture or demonstrating an operator
 * override.
 *
 * The fixtures declare what each scenario does under the default policy. When
 * autonomy or the kill-switch is overridden the run is showing what changes,
 * so holding it to the fixture's numbers would report a working safety control
 * as a failure.
 */
export function isPolicyOverridden(limits: DefenseLimits): boolean {
  return limits.autonomy !== 'shadow' || limits.killSwitch;
}

/**
 * Runs Buy -> Ship -> Dispute -> Defend for one scenario.
 *
 * `now` is fixed per run and advanced explicitly rather than read from the wall
 * clock, because fact values like days-past-ETA are part of the evidence and
 * must not depend on when the demo happened to be executed.
 */
export async function runScenario(
  scenario: DefenseScenario,
  limits: DefenseLimits,
  deps: {
    readonly assessor: Assessor;
    readonly executor: DisputeExecutor & { readonly calls: readonly string[] };
    readonly line: CartLine;
    readonly epoch?: Date;
  },
): Promise<ScenarioRun> {
  const clock = fixedClock(deps.epoch ?? SCENARIO_EPOCH);
  const orderId = `ord_${scenario.id}` as OrderId;

  // --- Buy ----------------------------------------------------------------
  let order = createOrder({
    id: orderId,
    // Email is stored only as a hash (4.12). Never a real address.
    buyerEmailHash: 'a'.repeat(64),
    lines: [deps.line],
    shippingCents: SHIPPING_CENTS,
    currency: 'USD',
    shippingAddressRef: 'addr_ref_oakland_1',
    now: clock.now(),
  });
  order = appendLedger(
    order,
    'LISTING_SHOWN',
    { sku: deps.line.sku, title: deps.line.title, priceCents: deps.line.unitPriceCents, channel: 'chat' },
    clock.now(),
  );
  order = appendLedger(order, 'CONSENT_GIVEN', { channel: 'chat', scope: 'purchase' }, clock.now());
  order = attachCapture(order, `CAP_${scenario.id}`, clock.now());

  // --- Ship ---------------------------------------------------------------
  const carrier = createCarrierSimulator();
  const shipment = carrier.create({
    orderId,
    scenario: scenario.shipment,
    promisedEta: new Date(clock.now().getTime() + 5 * 86_400_000),
    shippedAt: clock.now(),
    addressMatch: scenario.shipment !== 'address_mismatch',
  });
  order = attachShipment(order, shipment, clock.now());
  for (const event of shipment.events) {
    order = recordCarrierEvent(order, event, shipment, clock.now());
  }

  // Move the simulated clock past the last carrier event so the fact values the
  // gate sees are the ones the scenario is about.
  clock.advanceDays(scenario.shipment === 'in_transit' ? 2 : 3);

  // --- Dispute ------------------------------------------------------------
  const disputeId = `PP-D-${scenario.id}`;
  const amountCents = order.totalCents * scenario.amountMultiplier;
  order = markDisputeOpened(
    order,
    disputeId,
    { reason: scenario.reason, amountCents, status: scenario.status },
    clock.now(),
  );

  // The ledger-tampered scenario damages its own chain before the gate reads it.
  // The honest version of that fixture: the break is real, so the gate reacts to
  // a genuinely invalid chain rather than to a flag someone passed in.
  if (scenario.id === 'ledger-tampered') {
    order = {
      ...order,
      ledger: order.ledger.map((e, i) =>
        i === 2 ? { ...e, payload: { ...(e.payload as object), editedAfterTheFact: true } } : e,
      ),
    };
  }
  const verification = verifyChain(order.ledger);

  // --- Defend -------------------------------------------------------------
  const facts: GateFacts = { ...factsFor(order, clock.now()), ledgerValid: verification.valid };
  const timeline = order.ledger.map((e) => ({
    at: e.createdAt,
    label: e.type,
    detail: `sequence ${e.seq}`,
    evidenceRef: `ledger:seq:${e.seq}`,
  }));

  const outcome = await runDefense(
    {
      order,
      disputeId,
      reason: scenario.reason,
      status: scenario.status,
      amountCents,
      buyerText: scenario.buyerText,
      facts,
      ledgerValid: verification.valid,
      rootHash: verification.rootHash,
      timeline,
      now: clock.now(),
    },
    deps.assessor,
    deps.executor,
    limits,
  );

  const outcomeVerdict = outcome.gated.verdict;
  const didExecute = outcome.executed !== null;

  // See isPolicyOverridden: under a deliberate override this checks that the run
  // is internally consistent rather than that it reproduces the fixture.
  const matchesExpected = isPolicyOverridden(limits)
    ? didExecute === outcome.gated.execute
    : outcomeVerdict === scenario.expectedVerdict && didExecute === scenario.expectedExecute;

  return {
    scenario,
    order,
    outcome,
    shipment,
    amountCents,
    facts,
    executorCalls: deps.executor.calls,
    verification,
    outcomeVerdict,
    didExecute,
    matchesExpected,
  };
}

