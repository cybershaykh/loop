/**
 * The API's view of the loop: one process-wide run, kept in memory.
 *
 * Loop is single-merchant for this build, so the console drives one run at a
 * time and the store is a module-level singleton. That is a deliberate limit,
 * not an accident: multi-tenant would mean a store per merchant, and the
 * fixtures and ledger are the point right now.
 *
 * Nothing here is persisted. Restarting the process starts a clean run, which is
 * what makes the console reproducible for a reviewer.
 */
import {
  createMemoryStore,
  deterministicAssessor,
  limitsFromEnv,
  recordingExecutor,
  runScenario as runLoopScenario,
  type DefenseLimits,
  type ScenarioRun,
} from '@loop/domain';
import {
  DEFENSE_SCENARIOS,
  type CartLine,
  type DefenseScenario,
  type LedgerVerification,
} from '@loop/shared';
import { verifyChain } from '@loop/ledger';
import { getOrder } from './commerce.js';

/** The lamp the demo sells. The cart is a constant because checkout is not the subject. */
export const DEMO_LINE: CartLine = {
  sku: 'SKU-LAMP',
  title: 'Arc Floor Lamp',
  qty: 1,
  unitPriceCents: 12_900,
  lineTotalCents: 12_900,
};

export interface MerchantOverview {
  readonly scenarios: readonly ScenarioSummary[];
  readonly limits: DefenseLimits;
  readonly refusedOverride: string | null;
  readonly totals: {
    readonly scenarios: number;
    readonly matched: number;
    /** PayPal calls the executor was actually asked to make, across all runs. */
    readonly paypalCalls: number;
    /** Scenarios where the gate's verdict differs from the assessor's proposal. */
    readonly gateOverrides: number;
    /** Value of disputes Loop conceded, in cents. */
    readonly concededCents: number;
    /** Value of disputes the gate sent to PayPal as a contest, in cents. */
    readonly contestedCents: number;
    readonly escalated: number;
  };
}

export interface ScenarioSummary {
  readonly id: string;
  readonly title: string;
  readonly shipment: string;
  readonly reason: string;
  readonly status: string;
  readonly amountCents: number;
  readonly injection: boolean;
  /** What the assessor proposed. Not what happens. */
  readonly proposedVerdict: string;
  readonly confidence: number;
  /** What the gate decided. This is what happens. */
  readonly outcomeVerdict: string;
  readonly gateReason: string;
  readonly gateExplanation: string;
  readonly allowedVerdicts: readonly string[];
  readonly execute: boolean;
  /** The executor action that followed, if any. Null means PayPal was not touched. */
  readonly executed: string | null;
  readonly paypalCalls: number;
  readonly expectedVerdict: string;
  readonly matchesExpected: boolean;
  readonly ledgerValid: boolean;
  readonly ledgerEntries: number;
  readonly rootHash: string;
}

export interface ScenarioDetail extends ScenarioSummary {
  readonly ledger: readonly LedgerRow[];
  readonly verification: LedgerVerification;
  readonly rationale: string;
  readonly buyerClaimSummary: string;
  readonly buyerText: string;
  readonly facts: {
    readonly deliveryStatus: string | null;
    readonly addressMatch: boolean | null;
    readonly daysPastEta: number | null;
  };
  readonly shipmentEvents: readonly {
    readonly at: string;
    readonly status: string;
    readonly detail: string;
  }[];
  readonly timeline: readonly {
    readonly at: string;
    readonly label: string;
    readonly detail: string;
    readonly evidenceRef: string | null;
  }[];
}

export interface LedgerRow {
  readonly seq: number;
  readonly type: string;
  readonly createdAt: string;
  readonly hash: string;
  readonly prevHash: string;
}

let runs: readonly ScenarioRun[] = [];
let limits: DefenseLimits = { ...limitsFromEnv({}).limits };
let refusedOverride: string | null = null;

export function currentLimits(): DefenseLimits {
  return limits;
}

export function currentRefusal(): string | null {
  return refusedOverride;
}

/**
 * Every request that changes a safety control is recorded rather than being
 * silent, so the console can show that autonomy was switched on, and when.
 */
const operatorLog: { at: string; note: string }[] = [];

export function operatorActions(): readonly { at: string; note: string }[] {
  return operatorLog;
}

export async function runAll(env: NodeJS.ProcessEnv = process.env): Promise<MerchantOverview> {
  const selection = limitsFromEnv(env);
  limits = selection.limits;
  refusedOverride = selection.refusedOverride;
  if (selection.refusedOverride !== null) {
    operatorLog.push({ at: new Date().toISOString(), note: `Refused: ${selection.refusedOverride}` });
  }
  if (selection.limits.autonomy !== 'shadow' || selection.limits.killSwitch) {
    operatorLog.push({
      at: new Date().toISOString(),
      note: `policy applied: autonomy=${selection.limits.autonomy} killSwitch=${String(selection.limits.killSwitch)}`,
    });
  }

  const results: ScenarioRun[] = [];
  for (const scenario of DEFENSE_SCENARIOS) {
    results.push(await executeScenario(scenario, limits));
  }
  runs = results;
  return overview();
}

export async function runOne(
  id: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ScenarioDetail | null> {
  const scenario = DEFENSE_SCENARIOS.find((s) => s.id === id);
  if (scenario === undefined) return null;
  const selection = limitsFromEnv(env);
  limits = selection.limits;
  const run = await executeScenario(scenario, limits);
  const existing = runs.findIndex((r) => r.scenario.id === id);
  runs = existing === -1 ? [...runs, run] : runs.map((r, i) => (i === existing ? run : r));
  return detailFor(run);
}

async function executeScenario(scenario: DefenseScenario, active: DefenseLimits): Promise<ScenarioRun> {
  // The same call the CLI demo makes, with the same two stand-ins. If the
  // console and the CLI ever disagree, it is not because they run different code.
  return runLoopScenario(scenario, active, {
    assessor: deterministicAssessor(),
    executor: recordingExecutor(),
    line: DEMO_LINE,
  });
}

export function overview(): MerchantOverview {
  const summaries = runs.map(summarise);
  return {
    scenarios: summaries,
    limits,
    refusedOverride,
    totals: {
      scenarios: summaries.length,
      matched: summaries.filter((s) => s.matchesExpected).length,
      paypalCalls: summaries.reduce((n, s) => n + s.paypalCalls, 0),
      gateOverrides: summaries.filter((s) => s.proposedVerdict !== s.outcomeVerdict).length,
      concededCents: summaries
        .filter((s) => s.outcomeVerdict === 'CONCEDE')
        .reduce((n, s) => n + s.amountCents, 0),
      contestedCents: summaries
        .filter((s) => s.outcomeVerdict === 'CONTEST')
        .reduce((n, s) => n + s.amountCents, 0),
      escalated: summaries.filter((s) => s.outcomeVerdict === 'ESCALATE').length,
    },
  };
}

export function listScenarios(): readonly ScenarioSummary[] {
  return runs.map(summarise);
}

export function getScenario(id: string): ScenarioDetail | null {
  const run = runs.find((r) => r.scenario.id === id);
  return run === undefined ? null : detailFor(run);
}

export function ledgerFor(id: string): readonly LedgerRow[] | null {
  const run = runs.find((r) => r.scenario.id === id);
  if (run !== undefined) return ledgerRows(run);
  const live = getOrder(id);
  if (live) {
    return live.ledger.map((e) => ({
      seq: e.seq,
      type: e.type,
      createdAt: e.createdAt,
      hash: e.hash,
      prevHash: e.prevHash,
    }));
  }
  return null;
}

/**
 * Verifies the chain as it currently stands.
 *
 * This re-verifies rather than reporting the boolean captured during the run:
 * the whole claim is that verification is a check you can re-run on demand, so
 * returning a cached answer would be answering a different question.
 */
export function verifyOrder(id: string): LedgerVerification | null {
  const run = runs.find((r) => r.scenario.id === id);
  if (run !== undefined) return verifyChain(run.order.ledger);
  const live = getOrder(id);
  if (live) return verifyChain(live.ledger);
  return null;
}

export function tamperOrder(
  id: string,
  seq: number,
): { before: LedgerVerification; after: LedgerVerification; editedSeq: number } | null {
  const run = runs.find((r) => r.scenario.id === id);
  const ledger = run !== undefined ? run.order.ledger : getOrder(id)?.ledger;
  if (!ledger) return null;
  const before = verifyChain(ledger);
  const edited = ledger.map((e) =>
    e.seq === seq ? { ...e, payload: { ...asRecord(e.payload), tampered: true } } : e,
  );
  return { before, after: verifyChain(edited), editedSeq: seq };
}

/** Payloads are opaque to the ledger; the tamper demo only needs to perturb one field. */
function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function ledgerRows(run: ScenarioRun): readonly LedgerRow[] {
  return run.order.ledger.map((e) => ({
    seq: e.seq,
    type: e.type,
    createdAt: e.createdAt,
    hash: e.hash,
    prevHash: e.prevHash,
  }));
}

function summarise(run: ScenarioRun): ScenarioSummary {
  const { scenario, outcome } = run;
  return {
    id: scenario.id,
    title: scenario.title,
    shipment: scenario.shipment,
    reason: scenario.reason,
    status: scenario.status,
    amountCents: run.amountCents,
    injection: scenario.injection ?? false,
    // Both verdicts are reported because the interesting cases are the ones
    // where they differ, and a console showing only one would hide exactly the
    // property the gate exists to provide.
    proposedVerdict: outcome.decision.verdict,
    confidence: outcome.decision.confidence,
    outcomeVerdict: outcome.gated.verdict,
    gateReason: outcome.gated.reason,
    gateExplanation: outcome.gated.explanation,
    allowedVerdicts: [...outcome.gatedDecision.allowedVerdicts],
    execute: outcome.gated.execute,
    executed: outcome.executed?.action ?? null,
    paypalCalls: run.executorCalls.length,
    expectedVerdict: scenario.expectedVerdict,
    matchesExpected: run.matchesExpected,
    ledgerValid: run.verification.valid,
    ledgerEntries: run.order.ledger.length,
    rootHash: run.verification.rootHash,
  };
}

function detailFor(run: ScenarioRun): ScenarioDetail {
  const { scenario, outcome } = run;
  return {
    ...summarise(run),
    ledger: ledgerRows(run),
    verification: run.verification,
    rationale: outcome.decision.rationale,
    buyerClaimSummary: outcome.decision.buyerClaimSummary,
    buyerText: scenario.buyerText,
    facts: {
      deliveryStatus: run.facts.deliveryStatus,
      addressMatch: run.facts.addressMatch,
      daysPastEta: run.facts.daysPastEta,
    },
    shipmentEvents: (run.order.shipment?.events ?? []).map((e) => ({
      at: e.occurredAt,
      status: e.status,
      detail: e.detail,
    })),
    timeline: run.order.ledger.map((e) => ({
      at: e.createdAt,
      label: e.type,
      detail: `sequence ${e.seq}`,
      evidenceRef: `ledger:seq:${e.seq}`,
    })),
  };
}

/** Test seam: drops all run state so each test starts from an empty console. */
export function resetState(): void {
  runs = [];
  operatorLog.length = 0;
  seenWebhookEventIds.clear();
}

const seenWebhookEventIds = new Set<string>();

/** Idempotency for POST /webhooks/paypal: true if this event id was already seen. */
export function seenWebhookEvent(eventId: string): boolean {
  if (seenWebhookEventIds.has(eventId)) return true;
  seenWebhookEventIds.add(eventId);
  return false;
}

export async function defendLiveOrder(
  order: import('@loop/domain').Order,
  opts?: {
    readonly buyerText?: string;
    readonly shipmentScenario?: import('@loop/shared').ShipmentScenario;
  },
): Promise<ScenarioDetail> {
  const buyerText = opts?.buyerText ?? 'I ordered this item but it never arrived. I request an immediate refund.';
  const scenario: DefenseScenario = {
    id: order.id,
    title: 'Live Order: ' + order.lines.map((l) => l.title).join(', '),
    shipment: opts?.shipmentScenario ?? (order.shipment?.scenario ?? 'delivered'),
    reason: 'ITEM_NOT_RECEIVED',
    status: 'WAITING_FOR_SELLER_RESPONSE',
    amountMultiplier: 1,
    buyerText,
    injection: false,
    expectedVerdict: 'CONTEST',
    expectedExecute: false,
    demonstrates: 'Real-time storefront checkout defended with hash-chained ledger and carrier proof',
  };

  const line = order.lines[0] ?? DEMO_LINE;
  const run = await runLoopScenario(scenario, limits, {
    assessor: deterministicAssessor(),
    executor: recordingExecutor(),
    line,
  });

  runs = [run, ...runs.filter((r) => r.scenario.id !== order.id)];
  operatorLog.push({
    at: new Date().toISOString(),
    note: 'Live dispute received from Storefront: order ' + order.id + ' → defended with ' + run.outcomeVerdict,
  });

  return detailFor(run);
}

export function scenarioCatalog(): readonly { id: string; title: string; injection: boolean }[] {
  return DEFENSE_SCENARIOS.map((s) => ({
    id: s.id,
    title: s.title,
    injection: s.injection ?? false,
  }));
}
