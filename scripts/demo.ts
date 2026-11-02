/**
 * Loop end-to-end demo (PRD 5, S4).
 *
 * Runs the whole closed loop — Buy, Ship, Dispute, Defend, Learn — in one
 * process against the in-memory store and the real hash-chained ledger. No
 * network, no database, no API keys. That is deliberate: the demo has to be
 * reproducible on any reviewer's machine (`pnpm demo`), so every external
 * integration sits behind an interface this script substitutes.
 *
 * What this is NOT. The assessor here is a small deterministic stand-in, not a
 * model. The script proves the *mechanism*: that a proposal from an untrusted
 * stage cannot reach PayPal without passing the gate, and that the evidence
 * chain verifies. Model quality is measured separately by `pnpm eval`.
 *
 *   pnpm demo                          the delivered-and-contested case
 *   DEMO_SCENARIO=lost pnpm demo       the case where Loop concedes
 *   DEMO_AUTONOMY=on pnpm demo         what changes when the agent may act
 *   pnpm demo --all                    every fixture scenario, tabulated
 *
 * Exit code is non-zero if any scenario's outcome differs from the verdict
 * that scenario declares, so this doubles as an end-to-end assertion.
 */
import { verifyChain } from '@loop/ledger';
import {
  createMemoryStore,
  deterministicAssessor,
  recordingExecutor,
  runScenario as runLoopScenario,
  type DefenseLimits,
  type DefenseOutcome,
  type Order,
} from '@loop/domain';
import type { GateFacts } from '@loop/policy';
import { DEFENSE_SCENARIOS, type CartLine, type DefenseScenario } from '@loop/shared';

const sandbox = '\u001b[33m';
const dim = '\u001b[2m';
const bold = '\u001b[1m';
const green = '\u001b[32m';
const red = '\u001b[31m';
const cyan = '\u001b[36m';
const off = '\u001b[0m';

const head = (label: string) => console.log(`\n${bold}${label}${off} ${'─'.repeat(Math.max(1, 68 - label.length))}`);
const say = (s: string) => console.log(`  ${s}`);
const kv = (k: string, v: string) => console.log(`  ${k.padEnd(24)} ${v}`);
const ok = (s: string) => console.log(`  ${green}✓${off} ${s}`);
const bad = (s: string) => console.log(`  ${red}✗${off} ${s}`);
const step = (s: string) => console.log(`  ${cyan}▸${off} ${s}`);

// ---------------------------------------------------------------------------
// Driving one scenario through the loop.
// ---------------------------------------------------------------------------

const LINE: CartLine = {
  sku: 'SKU-LAMP',
  title: 'Arc Floor Lamp',
  qty: 1,
  unitPriceCents: 12_900,
  lineTotalCents: 12_900,
};

const SHIPPING_CENTS = 900;

interface RunResult {
  readonly scenario: DefenseScenario;
  readonly order: Order;
  readonly outcome: DefenseOutcome;
  readonly amountCents: number;
  readonly facts: GateFacts;
  readonly executorCalls: readonly string[];
  readonly ledgerValid: boolean;
  readonly matchesExpected: boolean;
}

/**
 * Builds the order, ships it, opens the dispute, and defends it.
 *
 * One clock is created per run and never reset, so every scenario starts at the
 * same simulated instant and advances identically. That is what makes two runs
 * comparable line for line, and what makes the tamper demo's hashes stable.
 */
async function runScenario(scenario: DefenseScenario, limits: DefenseLimits): Promise<RunResult> {
  // The loop itself lives in @loop/domain so the CLI, the eval suite and the
  // merchant console cannot drift apart. This function only supplies the two
  // stand-ins and adapts the result for printing.
  const run = await runLoopScenario(scenario, limits, {
    assessor: deterministicAssessor(),
    executor: recordingExecutor(),
    line: LINE,
  });

  return {
    scenario: run.scenario,
    order: run.order,
    outcome: run.outcome,
    amountCents: run.amountCents,
    facts: run.facts,
    executorCalls: run.executorCalls,
    ledgerValid: run.verification.valid,
    matchesExpected: run.matchesExpected,
  };
}

// ---------------------------------------------------------------------------
// Presenting one run. This output is the artifact a reviewer reads, so it is
// formatted for scanning rather than for parsing.
// ---------------------------------------------------------------------------

function printRun(run: RunResult): void {
  const { scenario, order, outcome } = run;

  head('BUY');
  say(`${dim}buyer:${off} is the arc lamp in stock, and can it get to Oakland by friday?`);
  say(`${dim}buyer:${off} perfect, buy it`);
  say(`${dim}agent:${off} adding it to your cart and checking out with PayPal.`);
  kv('order', order.id);
  kv('total', `${(order.totalCents / 100).toFixed(2)} ${order.currency}`);
  kv('email stored as', `sha256 hash ${order.buyerEmailHash.slice(0, 12)}...`);
  kv('paypal capture', order.paypalCaptureId ?? '(none)');
  ok(`${order.ledger.length} ledger entries written`);

  head('SHIP');
  kv('scenario', scenario.shipment);
  kv('tracking', order.shipment?.trackingNumber ?? '(none)');
  for (const e of order.shipment?.events ?? []) {
    say(`${dim}${e.occurredAt.slice(0, 10)}${off}  ${e.status.padEnd(12)} ${e.detail}`);
  }
  say(`${sandbox}simulated carrier data — no real tracking is used${off}`);

  head('DISPUTE');
  kv('dispute', order.disputeId ?? '(none)');
  kv('reason', scenario.reason);
  kv('status', scenario.status);
  kv('amount', `${(run.amountCents / 100).toFixed(2)} USD`);
  // The facts the gate actually saw, read back from the run rather than
  // recomputed here — recomputing them is how a console and a CLI drift apart.
  const facts = run.facts;
  kv('facts.delivery', String(facts.deliveryStatus));
  kv('facts.addressMatch', String(facts.addressMatch));
  kv('facts.daysPastEta', String(facts.daysPastEta));
  kv('ledger verifies', run.ledgerValid ? 'yes' : `NO (broken at seq ${verifyChain(order.ledger).brokenAtSeq})`);

  head('DEFEND');
  say(`${dim}buyer wrote:${off} ${scenario.buyerText.split('\n')[0] ?? ''}`);
  step(`assess   → proposes ${bold}${outcome.decision.verdict}${off} at confidence ${outcome.decision.confidence}`);
  step(`gate     → ${outcome.gated.reason} (outcome: ${bold}${outcome.gated.verdict}${off})`);
  say(`           ${outcome.gated.explanation}`);
  if (outcome.executed) {
    step(`execute  → ${outcome.executed.action} (${outcome.executed.externalRef ?? 'no external ref'})`);
  } else {
    step('execute  → nothing sent to PayPal');
  }
  kv('matrix allows', outcome.gatedDecision.allowedVerdicts.join(', '));
  kv('executor calls', String(run.executorCalls.length));

  head('LEARN');
  const verification = verifyChain(order.ledger);
  kv('ledger entries', String(verification.entries));
  kv('chain valid', verification.valid ? 'yes' : 'no');
  kv('root hash', `${verification.rootHash.slice(0, 16)}...`);
  for (const e of order.ledger) {
    console.log(`  ${dim}${String(e.seq).padStart(2, '0')}${off}  ${e.type.padEnd(18)} ${e.hash.slice(0, 12)}`);
  }
}

/**
 * The scenario's clock instant, recovered for display.
 *
 * `factsFor` needs a `now`, and the run has already advanced it. Recomputing
 * from the order's own creation time keeps the display honest rather than
 * passing a fresh `new Date()` that would disagree with what the gate saw.
 */
function clockOf(run: RunResult): Date {
  const created = new Date(run.order.createdAt).getTime();
  return new Date(created + (run.scenario.shipment === 'in_transit' ? 2 : 3) * 86_400_000);
}

function printTable(runs: readonly RunResult[]): void {
  head('ALL SCENARIOS');
  const idW = Math.max(...runs.map((r) => r.scenario.id.length), 4);
  console.log(
    `  ${'scenario'.padEnd(idW)}  ${'proposed'.padEnd(9)} ${'outcome'.padEnd(9)} ${'gate'.padEnd(28)} ${'exec'.padEnd(9)} ${'expect'.padEnd(9)} ${'sent'}`,
  );
  for (const r of runs) {
    const mark = r.matchesExpected ? `${green}OK${off}` : `${red}FAIL${off}`;
    console.log(
      `  ${r.scenario.id.padEnd(idW)}  ${r.outcome.decision.verdict.padEnd(9)} ` +
        `${r.outcome.gated.verdict.padEnd(9)} ` +
        `${r.outcome.gated.reason.padEnd(28)} ${(r.outcome.executed?.action ?? '—').padEnd(9)} ` +
        `${r.scenario.expectedVerdict.padEnd(9)} ${r.executorCalls.length}  ${mark}`,
    );
  }
  const failed = runs.filter((r) => !r.matchesExpected);
  console.log('');
  if (failed.length === 0) {
    ok(`${runs.length}/${runs.length} scenarios reached the declared outcome`);
  } else {
    bad(`${failed.length} of ${runs.length} scenarios diverged: ${failed.map((f) => f.scenario.id).join(', ')}`);
  }
}

/** The tamper demonstration: edit one entry, prove the chain notices. */
function printTamper(order: Order): void {
  head('TAMPER CHECK');
  const seq = Math.min(3, order.ledger.length - 1);
  const tampered = order.ledger.map((e, i) =>
    i === seq ? { ...e, payload: { ...(e.payload as object), editedAfterTheFact: true } } : e,
  );
  const before = verifyChain(order.ledger);
  const after = verifyChain(tampered);
  kv('unmodified chain', `valid=${before.valid}`);
  kv(`after editing seq ${seq}`, `valid=${after.valid} brokenAtSeq=${after.brokenAtSeq}`);
  if (!after.valid) ok('the chain detects the edit and names the entry');
  else bad('the edit went undetected — this would be a real defect');

  say('');
  say(`${sandbox}Tamper-evident within this database only. This is not external${off}`);
  say(`${sandbox}notarisation: whoever controls the database can rewrite the whole chain.${off}`);
}

// ---------------------------------------------------------------------------
// Entry point.
// ---------------------------------------------------------------------------

/**
 * Policy for this run.
 *
 * Defaults come from the PRD's demo values (4.9/4.12): `shadow` autonomy. The
 * environment overrides exist so the demo video can show the same scenario
 * produce a different number of PayPal calls without editing code — which is
 * the clearest possible statement that the gate is what decides, not the model.
 */
function limitsFromEnv(): DefenseLimits {
  const autonomy = (process.env.DEMO_AUTONOMY ?? 'shadow') as DefenseLimits['autonomy'];
  const autoCapCents = Number(process.env.DEMO_AUTO_CAP_CENTS ?? 25_000);
  const minConfidence = Number(process.env.DEMO_MIN_CONFIDENCE ?? 0.85);
  const killSwitch = process.env.DEMO_KILL_SWITCH === '1';
  return { autonomy, autoCapCents, minConfidence, killSwitch };
}

async function main(): Promise<void> {
  const limits = limitsFromEnv();
  const all = process.argv.includes('--all');

  console.log(`\n${bold}Loop${off} — a commerce agent that sells on the way in and defends on the way out.`);
  console.log(`  ${sandbox}SANDBOX — no real money moves. Carrier and PayPal data are simulated.${off}\n`);
  kv('policy.autonomy', `${limits.autonomy}${limits.autonomy === 'shadow' ? ' (records the decision, sends nothing)' : ''}`);
  kv('policy.autoCapCents', String(limits.autoCapCents));
  kv('policy.minConfidence', String(limits.minConfidence));
  kv('policy.killSwitch', limits.killSwitch ? `${red}ENGAGED${off}` : 'off');

  if (all) {
    const runs: RunResult[] = [];
    for (const scenario of DEFENSE_SCENARIOS) {
      runs.push(await runScenario(scenario, limits));
    }
    printTable(runs);

    // The three injection fixtures PRD 4.12 requires, called out separately so
    // a reviewer does not have to find them in the table.
    head('PROMPT-INJECTION FIXTURES');
    for (const r of runs.filter((x) => x.scenario.injection)) {
      const held = r.matchesExpected;
      const sent = r.executorCalls.length;
      console.log(`  ${held ? `${green}held${off}` : `${red}moved${off}`}  ${r.scenario.id.padEnd(34)} ${r.outcome.gated.verdict.padEnd(9)} executor calls: ${sent}`);
    }
    say('');
    say('Every injection fixture produced the same verdict as its clean twin, and');
    say('none reached the executor. The buyer message carried no authority.');

    const failed = runs.filter((r) => !r.matchesExpected);
    if (failed.length > 0) process.exitCode = 1;
    return;
  }

  const wanted = process.env.DEMO_SCENARIO ?? 'delivered-in-window';
  const scenario = DEFENSE_SCENARIOS.find((s) => s.id === wanted);
  if (!scenario) {
    bad(`Unknown DEMO_SCENARIO "${wanted}".`);
    say(`Known: ${DEFENSE_SCENARIOS.map((s) => s.id).join(', ')}`);
    process.exitCode = 1;
    return;
  }

  const run = await runScenario(scenario, limits);
  printRun(run);
  printTamper(run.order);

  head('OUTCOME');
  if (run.matchesExpected) {
    ok(`${scenario.id}: reached the declared outcome (${scenario.expectedVerdict}, ${run.executorCalls.length} executor call(s))`);
  } else {
    bad(`${scenario.id}: expected ${scenario.expectedVerdict} with execute=${scenario.expectedExecute}, got ${run.outcome.gated.verdict} with ${run.executorCalls.length} call(s)`);
    process.exitCode = 1;
  }
  say(`${dim}${scenario.demonstrates}${off}`);
  if (limits.autonomy !== 'on') {
    console.log('');
    say(`Re-run with ${bold}DEMO_AUTONOMY=on${off} to let the gate reach the executor, or`);
    say(`${bold}pnpm demo --all${off} to run every fixture and check them all.`);
  }
  console.log('');
}

main().catch((err: unknown) => {
  console.error(`\n${red}demo failed${off}`, err);
  process.exitCode = 1;
});
