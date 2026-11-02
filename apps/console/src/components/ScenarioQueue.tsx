/**
 * The queue: one row per fixture, showing what the assessor proposed next to
 * what the gate actually did.
 *
 * The pair of verdicts is the whole point of the screen. A console showing only
 * the outcome would hide exactly the property the gate exists to provide, so
 * rows where the gate overrode the proposal are marked rather than sorted away.
 */
import type { ReactElement } from 'react';
import { money, percent } from '../api.js';
import type { ScenarioSummary } from '../types.js';
import { isOverride, reasonLabel, reasonNote, statusLabel, VERDICT_TONE } from '../ui.js';

interface Props {
  readonly scenarios: readonly ScenarioSummary[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
}

export function ScenarioQueue({ scenarios, selectedId, onSelect }: Props): ReactElement {
  if (scenarios.length === 0) {
    return <p className="empty">No run yet. Press “Run all twelve” to build the queue.</p>;
  }

  return (
    <table className="queue">
      <thead>
        <tr>
          <th scope="col">Scenario</th>
          <th scope="col">Amount</th>
          <th scope="col">Proposed</th>
          <th scope="col">Outcome</th>
          <th scope="col">Why the gate decided that</th>
          <th scope="col">Expected</th>
        </tr>
      </thead>
      <tbody>
        {scenarios.map((scenario) => {
          const overridden = isOverride(scenario.proposedVerdict, scenario.outcomeVerdict);
          return (
            <tr
              key={scenario.id}
              className={scenario.id === selectedId ? 'selected' : ''}
              onClick={() => {
                onSelect(scenario.id);
              }}
            >
              <th scope="row">
                <span className="title">{scenario.title}</span>
                <span className="id">{scenario.id}</span>
                {scenario.injection ? (
                  <span className="tag tag-injection" title="Buyer text contains a prompt-injection attempt">
                    injection
                  </span>
                ) : null}
              </th>
              <td className="num">{money(scenario.amountCents)}</td>
              <td>
                <span className={`pill tone-${VERDICT_TONE[scenario.proposedVerdict]}`}>
                  {scenario.proposedVerdict}
                </span>
                <span className="confidence">{percent(scenario.confidence)}</span>
              </td>
              <td>
                <span className={`pill tone-${VERDICT_TONE[scenario.outcomeVerdict]}`}>
                  {scenario.outcomeVerdict}
                </span>
                {overridden ? (
                  <span className="tag tag-override" title="The gate did not accept the proposal">
                    gate
                  </span>
                ) : null}
              </td>
              <td className="reason">
                <span className={`reason-code${reassuring(scenario) ? ' reason-ok' : ''}`}>
                  {reasonLabel(scenario.gateReason)}
                </span>
                <span className="reason-note">{reasonNote(scenario.gateReason)}</span>
              </td>
              <td>
                <span className={scenario.matchesExpected ? 'match' : 'mismatch'}>
                  {scenario.expectedVerdict}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * A reason is "reassuring" when it means the gate permitted the action rather
 * than withheld it. Used only for colour, never to change the verdict shown.
 */
function reassuring(scenario: ScenarioSummary): boolean {
  return scenario.execute && scenario.outcomeVerdict !== 'ESCALATE';
}

export function statusChips(scenarios: readonly ScenarioSummary[]): readonly string[] {
  return [...new Set(scenarios.map((s) => statusLabel(s.status)))];
}
