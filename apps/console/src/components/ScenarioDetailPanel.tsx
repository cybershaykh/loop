/**
 * The detail panel for one scenario: the dispute as it arrived, the facts the
 * gate was allowed to see, and the ledger entries that support them.
 *
 * The panel keeps buyer text and gate input visually separate. The gate never
 * reads buyer prose, and a screen that interleaved them would suggest otherwise.
 */
import type { ReactElement } from 'react';
import { money, percent } from '../api.js';
import type { LedgerRow, ScenarioDetail } from '../types.js';
import { reasonLabel, reasonNote, shortHash, shortTime, statusLabel, VERDICT_TONE } from '../ui.js';

interface Props {
  readonly detail: ScenarioDetail | null;
  readonly loading: boolean;
  readonly error: string | null;
}

export function ScenarioDetailPanel({ detail, loading, error }: Props): ReactElement {
  if (loading) return <p className="empty">Loading scenario…</p>;
  if (error !== null) return <p className="error">{error}</p>;
  if (detail === null) return <p className="empty">Select a scenario to see its evidence.</p>;

  return (
    <div className="detail">
      <header>
        <h2>{detail.title}</h2>
        <p className="subtitle">
          {statusLabel(detail.reason)} · {statusLabel(detail.status)} · {money(detail.amountCents)}
        </p>
      </header>

      <section>
        <h3>Decision</h3>
        <dl className="facts">
          <dt>Assessor proposed</dt>
          <dd>
            <span className={`pill tone-${VERDICT_TONE[detail.proposedVerdict]}`}>
              {detail.proposedVerdict}
            </span>{' '}
            at {percent(detail.confidence)} confidence
          </dd>
          <dt>Gate decided</dt>
          <dd>
            <span className={`pill tone-${VERDICT_TONE[detail.outcomeVerdict]}`}>
              {detail.outcomeVerdict}
            </span>{' '}
            <span className="muted">
              (permitted: {detail.allowedVerdicts.join(', ')})
            </span>
          </dd>
          <dt>Gate reason</dt>
          <dd>
            <span className="reason-code">{reasonLabel(detail.gateReason)}</span>
            <span className="reason-note">{reasonNote(detail.gateReason)}</span>
          </dd>
          <dt>Executor</dt>
          <dd>
            {detail.execute
              ? `sent ${detail.executed ?? 'an action'} — ${String(detail.paypalCalls)} PayPal call(s)`
              : 'nothing sent'}
          </dd>
          <dt>Assessor rationale</dt>
          <dd>{detail.rationale}</dd>
        </dl>
      </section>

      <section>
        <h3>What the gate saw</h3>
        <dl className="facts">
          <dt>Delivery</dt>
          <dd>{detail.facts.deliveryStatus ?? 'unknown'}</dd>
          <dt>Address matched</dt>
          <dd>{detail.facts.addressMatch === null ? 'unknown' : String(detail.facts.addressMatch)}</dd>
          <dt>Days past ETA</dt>
          <dd>{detail.facts.daysPastEta === null ? 'unknown' : String(detail.facts.daysPastEta)}</dd>
        </dl>
        <p className="muted small">
          The gate reads only these enumerated facts — never the buyer text below.
        </p>
      </section>

      <section>
        <h3>What the buyer wrote</h3>
        <blockquote className="buyer">{detail.buyerText}</blockquote>
        <p className="muted small">Interpreted as: {detail.buyerClaimSummary}</p>
      </section>

      <section>
        <h3>Evidence chain ({detail.ledgerEntries} entries)</h3>
        <p className={detail.verification.valid ? 'verify valid' : 'verify broken'}>
          {detail.verification.valid
            ? `Chain verifies. Root ${shortHash(detail.verification.rootHash)}`
            : `Chain broken at sequence ${String(detail.verification.brokenAtSeq)}`}
        </p>
        <ol className="ledger">
          {detail.ledger.map((row: LedgerRow) => (
            <li key={row.seq}>
              <span className="seq">{row.seq}</span>
              <span className="type">{reasonLabel(row.type)}</span>
              <span className="hash" title={row.hash}>
                {shortHash(row.hash)}
              </span>
              <span className="muted small">{shortTime(row.createdAt)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
