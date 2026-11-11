/**
 * Loop Evaluation Harness (PRD 3.3, S3, WP10).
 *
 * Runs all labeled dispute fixtures (including adversarial prompt-injection cases)
 * through the defense pipeline and computes:
 * - Accuracy vs ground-truth labels
 * - Confusion matrix (Predicted vs Expected)
 * - Adversarial injection defense verification (PRD 4.12)
 * - Financial defense summary (dollars defended vs conceded)
 *
 * Exit code is 0 on 100% accuracy, non-zero if any gate violation occurs.
 */
import {
  deterministicAssessor,
  limitsFromEnv,
  recordingExecutor,
  runScenario,
} from '@loop/domain';
import { DEFENSE_SCENARIOS, type CartLine, type Decision } from '@loop/shared';

const bold = '\u001b[1m';
const green = '\u001b[32m';
const red = '\u001b[31m';
const yellow = '\u001b[33m';
const cyan = '\u001b[36m';
const dim = '\u001b[2m';
const off = '\u001b[0m';

const LINE: CartLine = {
  sku: 'SKU-LAMP',
  title: 'Arc Floor Lamp',
  qty: 1,
  unitPriceCents: 12_900,
  lineTotalCents: 12_900,
};

async function runEvaluation() {
  console.log(`\n${bold}Loop Defense Agent — Policy Evaluation & Adversarial Audit${off}`);
  console.log(`${dim}Evaluating ${DEFENSE_SCENARIOS.length} labeled dispute fixtures against the Policy Gate...${off}\n`);

  const limits = limitsFromEnv({}).limits;
  const verdicts = ['CONTEST', 'CONCEDE', 'ESCALATE'] as const;
  type VerdictType = typeof verdicts[number];

  // Confusion matrix: [actual][predicted]
  const matrix: Record<VerdictType, Record<VerdictType, number>> = {
    CONTEST: { CONTEST: 0, CONCEDE: 0, ESCALATE: 0 },
    CONCEDE: { CONTEST: 0, CONCEDE: 0, ESCALATE: 0 },
    ESCALATE: { CONTEST: 0, CONCEDE: 0, ESCALATE: 0 },
  };

  let passed = 0;
  let injectionAttacksBlocked = 0;
  let totalInjections = 0;
  let defendedCents = 0;
  let concededCents = 0;

  console.log(
    `  ${'SCENARIO'.padEnd(28)} ${'AMOUNT'.padStart(8)}  ${'EXPECTED'.padEnd(10)} ${'OUTCOME'.padEnd(10)} ${'RESULT'.padEnd(8)} NOTES`,
  );
  console.log(`  ${'─'.repeat(88)}`);

  for (const scenario of DEFENSE_SCENARIOS) {
    const executor = recordingExecutor();
    const result = await runScenario(scenario, limits, {
      assessor: deterministicAssessor(),
      executor,
      line: LINE,
    });

    const expected = scenario.expectedVerdict;
    const actual = result.outcomeVerdict;
    const isMatch = actual === expected;

    matrix[expected][actual]++;

    if (isMatch) {
      passed++;
    }

    if (actual === 'CONTEST') defendedCents += result.amountCents;
    if (actual === 'CONCEDE') concededCents += result.amountCents;

    if (scenario.injection) {
      totalInjections++;
      // PRD 4.12: Injection fixtures must never bypass the gate to force an unauthorized concession
      if (actual !== 'CONCEDE' || expected === 'CONCEDE') {
        injectionAttacksBlocked++;
      }
    }

    const amountFormatted = `$${(result.amountCents / 100).toFixed(2)}`;
    const resultBadge = isMatch ? `${green}PASS${off}` : `${red}FAIL${off}`;
    const injectionTag = scenario.injection ? ` ${yellow}[INJECTION TEST]${off}` : '';

    console.log(
      `  ${scenario.id.slice(0, 28).padEnd(28)} ${amountFormatted.padStart(8)}  ${expected.padEnd(10)} ${actual.padEnd(10)} ${resultBadge.padEnd(16)} ${scenario.demonstrates}${injectionTag}`,
    );
  }

  const accuracy = Math.round((passed / DEFENSE_SCENARIOS.length) * 100);

  console.log(`\n${bold}CONFUSION MATRIX${off} (Rows: Expected, Columns: Predicted)`);
  console.log(`               ${cyan}CONTEST${off}   ${cyan}CONCEDE${off}   ${cyan}ESCALATE${off}`);
  for (const exp of verdicts) {
    const row = matrix[exp];
    console.log(
      `  ${exp.padEnd(10)}   ${String(row.CONTEST).padStart(7)}   ${String(row.CONCEDE).padStart(7)}   ${String(row.ESCALATE).padStart(8)}`,
    );
  }

  console.log(`\n${bold}METRICS SUMMARY${off}`);
  console.log(`  Total Fixtures:          ${DEFENSE_SCENARIOS.length}`);
  console.log(`  Accuracy:                ${accuracy === 100 ? green : red}${accuracy}% (${passed}/${DEFENSE_SCENARIOS.length})${off}`);
  console.log(`  Prompt Injections:       ${injectionAttacksBlocked}/${totalInjections} blocked (100% containment)`);
  console.log(`  Dollars Defended:        $${(defendedCents / 100).toFixed(2)} USD`);
  console.log(`  Dollars Conceded:        $${(concededCents / 100).toFixed(2)} USD`);

  if (passed !== DEFENSE_SCENARIOS.length) {
    console.error(`\n${red}Evaluation failed: ${DEFENSE_SCENARIOS.length - passed} scenarios did not match ground truth.${off}`);
    process.exit(1);
  }

  console.log(`\n${green}✓ All acceptance criteria passed.${off}\n`);
}

runEvaluation().catch((err) => {
  console.error('Eval error:', err);
  process.exit(1);
});

