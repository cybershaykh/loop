/**
 * The Evidence Ledger panel: inspects the hash-chained audit trail for the selected
 * order and provides an interactive tamper check demonstration for the audience.
 */
import { useState, type ReactElement } from 'react';
import { api, errorMessage } from '../api.js';
import type { LedgerRow, TamperResult, Verification } from '../types.js';
import { ledgerEventIcon, shortHash } from '../ui.js';

interface Props {
  readonly scenarioId: string | null;
  readonly entries: readonly LedgerRow[];
  readonly verification: Verification | null;
}

export function LedgerPanel({ scenarioId, entries, verification }: Props): ReactElement {
  const [tamper, setTamper] = useState<TamperResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runTamper(): Promise<void> {
    if (scenarioId === null) return;
    setBusy(true);
    setError(null);
    try {
      // Sequence 1 is the first entry after ORDER_CREATED
      setTamper(await api.tamper(scenarioId, 1));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  if (scenarioId === null) {
    return <p className="empty">Select a dispute above to inspect its cryptographic Evidence Ledger.</p>;
  }

  const isValid = verification?.valid === true;

  return (
    <div className="ledger-panel">
      <div className="panel-header-row" style={{ marginBottom: '12px' }}>
        <div>
          <h2>Evidence Ledger Chain</h2>
          <span className="subtitle">
            Order: {scenarioId} · {entries.length} Hash-Chained Events
          </span>
        </div>

        <span className={`verify-badge ${isValid ? 'valid' : 'broken'}`}>
          {isValid ? '🛡️ Tamper-Proof Chain Intact' : `⚠️ Broken at Seq ${verification && !verification.valid ? verification.brokenAtSeq : '?'}`}
        </span>
      </div>

      <div className="detail-card">
        <dl className="facts-grid">
          <dt>Ledger Root Hash:</dt>
          <dd className="mono" style={{ fontSize: '11px', color: 'var(--muted)' }}>
            {verification === null ? '—' : shortHash(verification.rootHash)}
          </dd>
          <dt>Hashing Standard:</dt>
          <dd>SHA-256 Canonical JSON Chaining</dd>
        </dl>
      </div>

      {/* Live Tamper Detection Demo */}
      <div className="tamper-box">
        <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--fg)', marginBottom: '4px' }}>
          ⚡ Live Anti-Fraud Tamper Test
        </div>
        <p>
          Simulate a malicious actor trying to edit the database record after the fact. Click below to verify that the cryptographic chain immediately flags unauthorized modification:
        </p>

        <button
          type="button"
          className="btn-tamper"
          onClick={() => void runTamper()}
          disabled={busy || entries.length === 0}
        >
          {busy ? 'Running cryptographic verification…' : '⚡ Simulate Tampering with Entry #1'}
        </button>

        {error !== null ? <p className="error" style={{ marginTop: '8px' }}>{error}</p> : null}

        {tamper !== null ? (
          <div className="tamper-result-box">
            <div style={{ fontWeight: 600, marginBottom: '6px' }}>
              Tamper Check Result (Sequence #{tamper.editedSeq} modified):
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div>
                Original Record:{' '}
                <span className={tamper.before.valid ? 'verify-badge valid' : 'verify-badge broken'}>
                  {tamper.before.valid ? '✓ Valid (Matches Root Hash)' : 'Broken'}
                </span>
              </div>
              <div>
                Tampered Record:{' '}
                <span className={tamper.after.valid ? 'verify-badge valid' : 'verify-badge broken'}>
                  {tamper.after.valid ? 'Valid' : `✗ BROKEN at Seq #${String(tamper.after.brokenAtSeq)} (Unauthorized Edit Caught!)`}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Event Timeline */}
      <h3 style={{ marginTop: '16px' }}>Evidence Event Timeline</h3>
      <ol className="ledger-timeline">
        {entries.map((row) => (
          <li key={row.seq}>
            <span className="timeline-seq">{row.seq}</span>
            <span style={{ fontSize: '16px' }}>{ledgerEventIcon(row.type)}</span>
            <span className="timeline-type">
              {row.type.replaceAll('_', ' ')}
            </span>
            <span className="timeline-hash" title={`Previous Hash: ${row.prevHash}`}>
              {row.hash.slice(0, 10)}…
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
