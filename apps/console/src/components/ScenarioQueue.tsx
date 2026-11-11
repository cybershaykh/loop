/**
 * The dispute queue: clean, filterable list of disputes comparing assessor
 * proposals with the authoritative policy gate decisions.
 */
import { useState, type ReactElement } from 'react';
import { money, percent } from '../api.js';
import type { ScenarioSummary } from '../types.js';
import {
  isOverride,
  reasonLabel,
  reasonNote,
  statusLabel,
  VERDICT_TONE,
  verdictIcon,
} from '../ui.js';

interface Props {
  readonly scenarios: readonly ScenarioSummary[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
}

type Filter = 'all' | 'contest' | 'concede' | 'escalate' | 'injection';

export function ScenarioQueue({ scenarios, selectedId, onSelect }: Props): ReactElement {
  const [filter, setFilter] = useState<Filter>('all');

  if (scenarios.length === 0) {
    return <p className="empty">No disputes loaded yet. Loading scenarios…</p>;
  }

  const contestCount = scenarios.filter((s) => s.outcomeVerdict === 'CONTEST').length;
  const concedeCount = scenarios.filter((s) => s.outcomeVerdict === 'CONCEDE').length;
  const escalateCount = scenarios.filter((s) => s.outcomeVerdict === 'ESCALATE').length;
  const injectionCount = scenarios.filter((s) => s.injection).length;

  const filtered = scenarios.filter((s) => {
    if (filter === 'contest') return s.outcomeVerdict === 'CONTEST';
    if (filter === 'concede') return s.outcomeVerdict === 'CONCEDE';
    if (filter === 'escalate') return s.outcomeVerdict === 'ESCALATE';
    if (filter === 'injection') return s.injection;
    return true;
  });

  return (
    <div>
      <div className="panel-header-row">
        <div>
          <h2>Dispute Queue & Policy Decisions</h2>
          <span className="subtitle">
            Showing {filtered.length} of {scenarios.length} benchmark disputes
          </span>
        </div>

        <div className="filter-bar" role="tablist" aria-label="Filter disputes">
          <button
            type="button"
            className={`filter-btn ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All ({scenarios.length})
          </button>
          <button
            type="button"
            className={`filter-btn ${filter === 'contest' ? 'active' : ''}`}
            onClick={() => setFilter('contest')}
          >
            🛡️ Contested ({contestCount})
          </button>
          <button
            type="button"
            className={`filter-btn ${filter === 'concede' ? 'active' : ''}`}
            onClick={() => setFilter('concede')}
          >
            🤝 Conceded ({concedeCount})
          </button>
          <button
            type="button"
            className={`filter-btn ${filter === 'escalate' ? 'active' : ''}`}
            onClick={() => setFilter('escalate')}
          >
            ⚠️ Escalated ({escalateCount})
          </button>
          <button
            type="button"
            className={`filter-btn ${filter === 'injection' ? 'active' : ''}`}
            onClick={() => setFilter('injection')}
          >
            🛑 Injections ({injectionCount})
          </button>
        </div>
      </div>

      <div className="table-responsive">
        <table className="queue">
          <thead>
            <tr>
              <th scope="col">Dispute & Customer Order</th>
              <th scope="col">Amount</th>
              <th scope="col">AI Proposed</th>
              <th scope="col">Gate Decision</th>
              <th scope="col">Why Policy Decided This</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((scenario) => {
              const overridden = isOverride(scenario.proposedVerdict, scenario.outcomeVerdict);
              const isSelected = scenario.id === selectedId;

              return (
                <tr
                  key={scenario.id}
                  className={isSelected ? 'selected' : ''}
                  onClick={() => onSelect(scenario.id)}
                >
                  <th scope="row" className="title-col">
                    <span className="title">
                      {verdictIcon(scenario.outcomeVerdict)} {scenario.title}
                    </span>
                    <span className="id">
                      Order: {scenario.id} · {statusLabel(scenario.shipment)}
                    </span>
                    {scenario.injection ? (
                      <div>
                        <span className="tag tag-injection" title="Adversarial prompt injection attempt in buyer text">
                          🛑 Prompt Injection Attempt
                        </span>
                      </div>
                    ) : null}
                  </th>

                  <td className="num">{money(scenario.amountCents)}</td>

                  <td>
                    <span className={`pill tone-${VERDICT_TONE[scenario.proposedVerdict]}`}>
                      {scenario.proposedVerdict}
                    </span>
                    <span className="muted small" style={{ marginLeft: '4px' }}>
                      {percent(scenario.confidence)}
                    </span>
                  </td>

                  <td>
                    <span className={`pill tone-${VERDICT_TONE[scenario.outcomeVerdict]}`}>
                      {verdictIcon(scenario.outcomeVerdict)} {scenario.outcomeVerdict}
                    </span>
                    {overridden ? (
                      <span className="tag tag-override" title="Policy gate overrode the AI's proposal">
                        Gate Guardrail
                      </span>
                    ) : null}
                  </td>

                  <td className="reason">
                    <div className="reason-code">{reasonNote(scenario.gateReason)}</div>
                    <div className="reason-note">Code: {reasonLabel(scenario.gateReason)}</div>
                  </td>

                  <td>
                    <span className="match-badge">
                      ✓ {scenario.expectedVerdict}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
