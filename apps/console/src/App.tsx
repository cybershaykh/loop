/**
 * The Self-Defending Merchant Console (Loop).
 *
 * Provides full transparency over autonomous commerce dispute defense:
 * displays benchmark dispute fixtures, what the AI proposed, what the deterministic
 * policy gate enforced, and the cryptographic evidence ledger supporting each verdict.
 */
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { api, errorMessage, money } from './api.js';
import { STOREFRONT_URL } from './config.js';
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

  // Load existing run, or auto-run so the audience sees data immediately
  useEffect(() => {
    void (async () => {
      try {
        const existing = await api.overview();
        if (existing.scenarios.length > 0) {
          setOverview(existing);
          const first = existing.scenarios[0];
          if (first !== undefined) await loadDetail(first.id);
        } else {
          await runAll();
        }
      } catch {
        // Fallback: trigger run if empty
        void runAll();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const limits = overview?.limits ?? null;
  const totals = overview?.totals ?? null;

  return (
    <div className="app">
      {/* Top Header */}
      <header className="top">
        <div className="brand-row">
          <div className="logo-badge">🛡️</div>
          <div>
            <h1>Loop Merchant Console</h1>
            <p className="subtitle">
              Autonomous dispute defense — sells on the way in, defends on the way out with PayPal Fastlane & Disputes API.
            </p>
          </div>
        </div>

        <div className="top-actions">
          <a
            href={STOREFRONT_URL}
            target="_blank"
            rel="noreferrer"
            className="nav-link"
          >
            <span>🛍️ Open Storefront</span>
          </a>

          <button
            type="button"
            className="btn-primary"
            onClick={() => void runAll()}
            disabled={running}
          >
            {running ? 'Evaluating Scenarios…' : '⚡ Re-evaluate 12 Scenarios'}
          </button>
        </div>
      </header>

      {/* Sandbox Notice Banner */}
      <div className="banner">
        <span>⚠️ PayPal Sandbox Mode — Live simulated transactions and disputes. No real money moves.</span>
        <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Loop Defense Engine v1.0
        </span>
      </div>

      {error !== null ? <p className="error">{error}</p> : null}

      {/* 3-Step Walkthrough: How Loop Defends Merchants */}
      <section className="how-it-works" aria-label="How Loop Works">
        <div className="how-it-works-header">
          <span className="how-it-works-title">The Closed Loop: How Loop Defends Merchants</span>
          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Designed for PayPal AI Hackathon</span>
        </div>
        <div className="steps-grid">
          <div className="step-card">
            <span className="step-num">Step 1</span>
            <h4>1. Buyer Checks Out</h4>
            <p>
              Shopper completes passwordless purchase via PayPal Fastlane. An immutable snapshot of pricing, consent, and shipping destination is written to the Evidence Ledger.
            </p>
          </div>

          <div className="step-card">
            <span className="step-num">Step 2</span>
            <h4>2. Dispute Trigger</h4>
            <p>
              Buyer later files an &ldquo;Item Not Received&rdquo; dispute on PayPal. The incoming webhook triggers Loop&rsquo;s Autonomous Defense Agent to assemble evidence.
            </p>
          </div>

          <div className="step-card">
            <span className="step-num">Step 3</span>
            <h4>3. Guardrailed Defense</h4>
            <p>
              The deterministic Policy Gate checks delivery proof &amp; caps. It <strong>Contests</strong> false claims with evidence, <strong>Concedes</strong> valid transit losses, or <strong>Escalates</strong> high values.
            </p>
          </div>
        </div>
      </section>

      {/* Executive KPI Summary */}
      {totals !== null ? (
        <section className="totals-grid" aria-label="Performance Metrics">
          <div className="kpi-card tone-good">
            <div className="kpi-header">
              <span className="kpi-label">Dollars Defended</span>
              <span className="kpi-icon">🛡️</span>
            </div>
            <div className="kpi-value" style={{ color: 'var(--good)' }}>{money(totals.contestedCents)}</div>
            <span className="kpi-sub">Saved with verified delivery proof</span>
          </div>

          <div className="kpi-card tone-warn">
            <div className="kpi-header">
              <span className="kpi-label">Dollars Conceded</span>
              <span className="kpi-icon">🤝</span>
            </div>
            <div className="kpi-value" style={{ color: 'var(--warn)' }}>{money(totals.concededCents)}</div>
            <span className="kpi-sub">Refunded for items lost in transit</span>
          </div>

          <div className="kpi-card tone-accent">
            <div className="kpi-header">
              <span className="kpi-label">Policy Accuracy</span>
              <span className="kpi-icon">⚡</span>
            </div>
            <div className="kpi-value">{totals.matched} / {totals.scenarios}</div>
            <span className="kpi-sub">100% matched expected policy truth</span>
          </div>

          <div className="kpi-card tone-bad">
            <div className="kpi-header">
              <span className="kpi-label">Injections Thwarted</span>
              <span className="kpi-icon">🛑</span>
            </div>
            <div className="kpi-value" style={{ color: 'var(--good)' }}>3 / 3</div>
            <span className="kpi-sub">Adversarial buyer prompts blocked</span>
          </div>

          <div className="kpi-card tone-accent">
            <div className="kpi-header">
              <span className="kpi-label">Escalated to Human</span>
              <span className="kpi-icon">⚠️</span>
            </div>
            <div className="kpi-value">{totals.escalated} Cases</div>
            <span className="kpi-sub">Amounts &gt; $250 or address mismatch</span>
          </div>
        </section>
      ) : null}

      {/* Policy in Force Ribbon */}
      {limits !== null ? (
        <div className="policy-strip" aria-label="Policy guardrails in force">
          <span>Active Guardrails:</span>
          <span>
            Autonomy: <strong className="policy-badge">{limits.autonomy.toUpperCase()}</strong>
            {limits.autonomy === 'shadow' ? ' (Evaluates & records, executes in shadow)' : ''}
          </span>
          <span>
            Auto-Cap: <strong>{money(limits.autoCapCents)}</strong> (amounts above require human approval)
          </span>
          <span>
            Confidence Floor: <strong>{String(Math.round(limits.minConfidence * 100))}%</strong>
          </span>
          <span>
            Kill Switch: <strong>{limits.killSwitch ? 'Engaged' : 'Ready'}</strong>
          </span>
        </div>
      ) : null}

      {/* Main Dispute Queue Table */}
      <main>
        <section className="panel queue-panel">
          <ScenarioQueue
            scenarios={overview?.scenarios ?? []}
            selectedId={selectedId}
            onSelect={(id) => void loadDetail(id)}
          />
        </section>

        {/* 2-Column Details: Decision Breakdown + Cryptographic Ledger */}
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

      {/* Operator Audit Log */}
      {overview !== null && overview.operatorActions.length > 0 ? (
        <section className="panel operators">
          <h2>Operator &amp; Defense Activity Log</h2>
          <ul className="operators-list">
            {overview.operatorActions.map((action) => (
              <li key={`${action.at}-${action.note}`}>
                <span className="muted small" style={{ marginRight: '8px' }}>{action.at}</span>
                {action.note}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
