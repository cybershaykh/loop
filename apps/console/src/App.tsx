/**
 * The merchant console.
 *
 * One screen, driven by one API call. `POST /loop/run` builds all twelve
 * fixtures and returns the console's entire view, so the header totals, the
 * queue, and every detail panel are always consistent with a single run — there
 * is no client-side accumulation that could drift from the server's.
 */
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { api, errorMessage, money } from './api.js';
import { LedgerPanel } from './components/LedgerPanel.js';
import { ScenarioDetailPanel } from './components/ScenarioDetailPanel.js';
import { ScenarioQueue } from './components/ScenarioQueue.js';
import type { Overview, ScenarioDetail } from './types.js';

export function App(): ReactElement {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ScenarioDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async (id: string): Promise<void> => {
    setSelectedId(id);
    setDetailLoading(true);
    setDetailError(null);
    try {
      setDetail(await api.scenario(id));
    } catch (cause) {
      setDetail(null);
      setDetailError(errorMessage(cause));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  async function runAll(): Promise<void> {
    setRunning(true);
    setError(null);
    try {
      const next = await api.runAll();
      setOverview(next);
      const first = next.scenarios[0];
      if (first !== undefined) await loadDetail(first.id);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setRunning(false);
    }
  }

  /** Show whatever the server already has, without starting a new run. */
  useEffect(() => {
    void (async () => {
      try {
        const existing = await api.overview();
        if (existing.scenarios.length > 0) {
          setOverview(existing);
          const first = existing.scenarios[0];
          if (first !== undefined) await loadDetail(first.id);
        }
      } catch {
        // A console opened before the API is up is not an error worth shouting
        // about; the Run button will report the failure when pressed.
      }
    })();
  }, [loadDetail]);

  const limits = overview?.limits ?? null;
  const totals = overview?.totals ?? null;

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Loop</h1>
          <p className="subtitle">
            Self-defending merchant console — every dispute, what Loop proposed, and what the
            policy gate allowed.
          </p>
        </div>
        <div className="controls">
          <button type="button" onClick={() => void runAll()} disabled={running}>
            {running ? 'Running…' : 'Run all twelve'}
          </button>
        </div>
      </header>

      <p className="banner">Sandbox — no real money moves.</p>

      {error !== null ? <p className="error">{error}</p> : null}

      {limits !== null ? (
        <section className="policy" aria-label="Policy in force">
          <h2>Policy in force</h2>
          <ul>
            <li>
              Autonomy <strong>{limits.autonomy}</strong>
              {limits.autonomy === 'shadow' ? ' (decides and records, sends nothing)' : null}
            </li>
            <li>
              Auto cap <strong>{money(limits.autoCapCents)}</strong> — above this a person decides
            </li>
            <li>
              Min confidence <strong>{String(Math.round(limits.minConfidence * 100))}%</strong>
            </li>
            <li>
              Kill switch <strong>{limits.killSwitch ? 'engaged' : 'off'}</strong>
            </li>
          </ul>
          {overview?.refusedOverride != null ? (
            <p className="warn">Refused an environment override: {overview.refusedOverride}</p>
          ) : null}
        </section>
      ) : null}

      {totals !== null ? (
        <section className="totals" aria-label="Run totals">
          <Figure label="Scenarios" value={`${String(totals.matched)}/${String(totals.scenarios)} matched`} />
          <Figure label="Gate overrides" value={String(totals.gateOverrides)} />
          <Figure label="PayPal calls made" value={String(totals.paypalCalls)} />
          <Figure label="Conceded" value={money(totals.concededCents)} />
          <Figure label="Contested" value={money(totals.contestedCents)} />
          <Figure label="Escalated" value={String(totals.escalated)} />
        </section>
      ) : null}

      <main>
        <section className="panel queue-panel">
          <h2>Dispute queue</h2>
          <ScenarioQueue
            scenarios={overview?.scenarios ?? []}
            selectedId={selectedId}
            onSelect={(id) => void loadDetail(id)}
          />
        </section>

        <div className="columns">
          <section className="panel">
            <ScenarioDetailPanel detail={detail} loading={detailLoading} error={detailError} />
          </section>
          <section className="panel">
            <LedgerPanel
              scenarioId={selectedId}
              entries={detail?.ledger ?? []}
              verification={detail?.verification ?? null}
            />
          </section>
        </div>
      </main>

      {overview !== null && overview.operatorActions.length > 0 ? (
        <section className="panel operators">
          <h2>Operator log</h2>
          <ul>
            {overview.operatorActions.map((action) => (
              <li key={`${action.at}-${action.note}`}>
                <span className="muted small">{action.at}</span> {action.note}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Figure({ label, value }: { readonly label: string; readonly value: string }): ReactElement {
  return (
    <div className="figure">
      <span className="figure-value">{value}</span>
      <span className="figure-label">{label}</span>
    </div>
  );
}
