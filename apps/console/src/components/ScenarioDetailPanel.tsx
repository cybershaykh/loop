/**
 * Detail panel for one dispute: clear visual verdict hero, untrusted buyer claim,
 * verified ground truth facts from the ledger, and plain-language explanation.
 */
import type { ReactElement } from 'react';
import { money, percent } from '../api.js';
import type { ScenarioDetail } from '../types.js';
import {
  reasonLabel,
  reasonNote,
  statusLabel,
  VERDICT_TONE,
  verdictIcon,
} from '../ui.js';

interface Props {
  readonly detail: ScenarioDetail | null;
  readonly loading: boolean;
  readonly error: string | null;
}

export function ScenarioDetailPanel({ detail, loading, error }: Props): ReactElement {
  if (loading) return <p className="empty">Loading dispute details…</p>;
  if (error !== null) return <p className="error">{error}</p>;
  if (detail === null) return <p className="empty">Select a dispute from the queue above to inspect its defense record.</p>;

  const tone = VERDICT_TONE[detail.outcomeVerdict];

  let verdictExplanation = '';
  if (detail.outcomeVerdict === 'CONTEST') {
    verdictExplanation = 'Carrier proof confirms item was delivered to the verified buyer address before dispute opened. Evidence Packet compiled and submitted to PayPal.';
  } else if (detail.outcomeVerdict === 'CONCEDE') {
    verdictExplanation = 'Carrier logs show package was lost or stalled past ETA. Claim conceded via accept_dispute_claim to save merchant dispute fees.';
  } else {
    verdictExplanation = 'Transaction exceeds autonomous safety limit or has ambiguous address facts. Escalated for 1-click human merchant authorization.';
  }

  return (
    <div className="detail">
      <div className="panel-header-row" style={{ marginBottom: '12px' }}>
        <div>
          <h2>{detail.title}</h2>
          <span className="subtitle">
            Dispute Reason: {statusLabel(detail.reason)} · Amount: {money(detail.amountCents)}
          </span>
        </div>
      </div>

      {/* Decision Hero Banner */}
      <div className={`decision-hero tone-${tone}`}>
        <div className="decision-hero-icon">{verdictIcon(detail.outcomeVerdict)}</div>
        <div className="decision-hero-text">
          <h3>
            Outcome: {detail.outcomeVerdict}
          </h3>
          <p>{verdictExplanation}</p>
        </div>
      </div>

      {/* Decision Summary Card */}
      <div className="detail-card">
        <h3>AI Assessor vs. Policy Gate</h3>
        <dl className="facts-grid">
          <dt>AI Proposed:</dt>
          <dd>
            <span className={`pill tone-${VERDICT_TONE[detail.proposedVerdict]}`}>
              {detail.proposedVerdict}
            </span>{' '}
            <span className="muted" style={{ fontWeight: 400 }}>
              (Confidence: {percent(detail.confidence)})
            </span>
          </dd>

          <dt>Gate Decided:</dt>
          <dd>
            <span className={`pill tone-${tone}`}>
              {verdictIcon(detail.outcomeVerdict)} {detail.outcomeVerdict}
            </span>
            <span className="muted" style={{ fontWeight: 400, marginLeft: '6px' }}>
              (Allowed by Policy: {detail.allowedVerdicts.join(', ')})
            </span>
          </dd>

          <dt>Gate Rule:</dt>
          <dd>
            <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
              {reasonNote(detail.gateReason)}
            </span>{' '}
            <span className="muted" style={{ fontWeight: 400 }}>
              [{reasonLabel(detail.gateReason)}]
            </span>
          </dd>

          <dt>PayPal Action:</dt>
          <dd>
            {detail.execute
              ? `Executed: ${detail.executed ?? 'PayPal API call'} (${String(detail.paypalCalls)} call)`
              : 'Shadow Mode: Logged and audited (no live money deducted in shadow)'}
          </dd>

          <dt>Explanation:</dt>
          <dd style={{ fontWeight: 400, lineHeight: 1.4 }}>{detail.rationale}</dd>
        </dl>
      </div>

      {/* What the Buyer Claimed */}
      <div className="detail-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <h3>Customer Claim (Untrusted Input)</h3>
          <span className="tag" style={{ background: '#f1f5f9', color: 'var(--muted)' }}>
            Quoted Data Only
          </span>
        </div>
        <blockquote className="buyer-quote">{detail.buyerText}</blockquote>
        <div style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '4px' }}>
          Interpreted summary: <strong>{detail.buyerClaimSummary}</strong>
          {detail.injection && (
            <span style={{ color: 'var(--bad)', display: 'block', marginTop: '4px', fontWeight: 600 }}>
              ⚠️ Prompt Injection detected: System stripped instruction intent and evaluated solely on verifiable facts.
            </span>
          )}
        </div>
      </div>

      {/* Ground Truth Facts from Ledger */}
      <div className="detail-card">
        <h3>Verified Ground Truth Facts</h3>
        <dl className="facts-grid">
          <dt>Delivery Status:</dt>
          <dd>
            {detail.facts.deliveryStatus === 'DELIVERED' ? (
              <span style={{ color: 'var(--good)' }}>✓ DELIVERED</span>
            ) : (
              <span>{detail.facts.deliveryStatus ?? 'UNKNOWN'}</span>
            )}
          </dd>

          <dt>Address Match:</dt>
          <dd>
            {detail.facts.addressMatch === true ? (
              <span style={{ color: 'var(--good)' }}>✓ Verified Destination Match</span>
            ) : detail.facts.addressMatch === false ? (
              <span style={{ color: 'var(--bad)' }}>✗ Address Mismatch</span>
            ) : (
              'Unknown'
            )}
          </dd>

          <dt>Days Past ETA:</dt>
          <dd>{detail.facts.daysPastEta === null ? '—' : `${detail.facts.daysPastEta} day(s)`}</dd>

          <dt>Ledger Chain:</dt>
          <dd>
            <span className={detail.verification.valid ? 'verify-badge valid' : 'verify-badge broken'}>
              {detail.verification.valid ? '✓ Cryptographically Valid' : '✗ Chain Broken'}
            </span>
          </dd>
        </dl>
      </div>
    </div>
  );
}
