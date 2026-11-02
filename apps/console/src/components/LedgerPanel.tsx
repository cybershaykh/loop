/**
 * The ledger panel: the hash chain for the selected scenario, plus the tamper
 * check.
 *
 * The tamper button hits a real endpoint that edits a *copy* of the chain
 * server-side and re-verifies it, so pressing it repeatedly is safe and the
 * result is produced by the same verifier the rest of the system uses.
 */
import { useState, type ReactElement } from 'react';
import { api, errorMessage } from '../api.js';
import type { LedgerRow, TamperResult, Verification } from '../types.js';
import { shortHash, shortTime } from '../ui.js';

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
      // Sequence 1 is the first entry after ORDER_CREATED, so the demo edits
      // inside the chain rather than at its head.
      setTamper(await api.tamper(scenarioId, 1));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  if (scenarioId === null) {
    return <p className="empty">Select a scenario to inspect its chain.</p>;
  }

  return (
    <div className="ledger-panel">
      <h2>Ledger — {scenarioId}</h2>

      <dl className="facts">
        <dt>Entries</dt>
        <dd>{entries.length}</dd>
        <dt>Root hash</dt>
        <dd className="mono">{verification === null ? '—' : shortHash(verification.rootHash)}</dd>
        <dt>Verification</dt>
        <dd className={verification?.valid === true ? 'verify valid' : 'verify broken'}>
          {verification === null
            ? 'not checked'
            : verification.valid
              ? 'valid'
              : `broken at sequence ${String(verification.brokenAtSeq)}`}
        </dd>
      </dl>

      <button
        type="button"
        onClick={() => {
          void runTamper();
        }}
        disabled={busy || entries.length === 0}
      >
        {busy ? 'Checking…' : 'Tamper with entry #1 and re-verify'}
      </button>

      {error !== null ? <p className="error">{error}</p> : null}

      {tamper !== null ? (
        <div className="tamper-result">
          <p>
            Edited sequence {tamper.editedSeq} on a copy of the chain.
          </p>
          <ul>
            <li className={tamper.before.valid ? 'verify valid' : 'verify broken'}>
              before: {tamper.before.valid ? 'valid' : `broken at ${String(tamper.before.brokenAtSeq)}`}
            </li>
            <li className={tamper.after.valid ? 'verify valid' : 'verify broken'}>
              after: {tamper.after.valid ? 'valid' : `broken at ${String(tamper.after.brokenAtSeq)}`}
            </li>
          </ul>
          <p className="muted small">
            The stored ledger is untouched: this is a tamper-evident check within Loop's own
            database, not external notarisation.
          </p>
        </div>
      ) : null}

      <ol className="ledger">
        {entries.map((row) => (
          <li key={row.seq}>
            <span className="seq">{row.seq}</span>
            <span className="type">{row.type.toLowerCase().replaceAll('_', ' ')}</span>
            <span className="hash mono" title={`prev ${row.prevHash}`}>
              {shortHash(row.hash)}
            </span>
            <span className="muted small">{shortTime(row.createdAt)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
