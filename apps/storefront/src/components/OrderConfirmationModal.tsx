import { useState, type ReactElement } from 'react';
import type { CheckoutConfirmOutput } from '@loop/shared';
import { formatMoney, storefrontApi } from '../api.js';
import { CONSOLE_URL } from '../config.js';

interface OrderConfirmationModalProps {
  readonly order: CheckoutConfirmOutput;
  readonly onClose: () => void;
}

export function OrderConfirmationModal({
  order,
  onClose,
}: OrderConfirmationModalProps): ReactElement {
  const [disputing, setDisputing] = useState(false);
  const [disputedResult, setDisputedResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSimulateDispute() {
    setDisputing(true);
    setError(null);
    try {
      const result = await storefrontApi.disputeOrder(order.orderId, {
        buyerText: 'The package never arrived at my door. I want a full refund.',
        shipmentScenario: 'delivered',
      });
      setDisputedResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDisputing(false);
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal-content">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div className="confirmation-badge">✓</div>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px' }}>Payment Captured with PayPal Fastlane</h2>
            <div style={{ fontSize: '13px', color: 'var(--muted)' }}>
              Order ID: <code className="mono">{order.orderId}</code>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '13px' }}>
          <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '8px' }}>
            <div style={{ color: 'var(--muted)', fontSize: '11px', textTransform: 'uppercase' }}>
              PayPal Capture
            </div>
            <strong>{order.captureId}</strong>
            <div style={{ marginTop: '4px' }}>Amount: {formatMoney(order.totalCents)}</div>
          </div>
          <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '8px' }}>
            <div style={{ color: 'var(--muted)', fontSize: '11px', textTransform: 'uppercase' }}>
              Tracking (Loop Logistics)
            </div>
            <strong>{order.trackingNumber}</strong>
            <div style={{ marginTop: '4px', color: 'var(--good)', fontWeight: 600 }}>
              Estimated: {order.estimatedDelivery}
            </div>
          </div>
        </div>

        {/* Evidence Ledger Badge */}
        <div
          style={{
            border: '1px solid var(--good)',
            background: 'color-mix(in srgb, var(--good) 8%, var(--panel))',
            padding: '12px 14px',
            borderRadius: '8px',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Evidence Ledger Chain Verified</strong>
            <span style={{ color: 'var(--good)', fontWeight: 700 }}>✓ {order.ledgerEntriesCount} entries</span>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: '12px', color: 'var(--muted)' }}>
            Captured: exact listing shown, Fastlane consent snapshot, PayPal capture ID, and carrier tracking.
          </p>
        </div>

        {/* The Closed Loop Bridge */}
        <div
          style={{
            border: '1px solid var(--line)',
            background: 'var(--bg)',
            padding: '14px',
            borderRadius: '8px',
          }}
        >
          <h4 style={{ margin: '0 0 6px', fontSize: '14px' }}>🔄 Experience The Closed Loop</h4>
          <p style={{ margin: '0 0 12px', fontSize: '12px', color: 'var(--muted)' }}>
            What happens if the buyer files a dispute for this purchase? Watch Loop pivot from shopping
            assistant to defense agent, using this order's ledger proof to defend the merchant.
          </p>

          {disputedResult === null ? (
            <button
              type="button"
              className="btn-dispute-trigger"
              onClick={() => void handleSimulateDispute()}
              disabled={disputing}
              style={{ width: '100%' }}
            >
              {disputing ? 'Filing dispute & defending…' : '⚡ Simulate Dispute & Defend via Policy Gate'}
            </button>
          ) : (
            <div
              style={{
                border: '1px solid var(--accent)',
                background: 'var(--panel)',
                padding: '12px',
                borderRadius: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <strong style={{ color: 'var(--good)' }}>✓ Autonomous Defense Complete!</strong>
                <span style={{ fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'var(--accent)', color: '#fff' }}>
                  {disputedResult.outcomeVerdict}
                </span>
              </div>
              <p style={{ margin: '0 0 8px', fontSize: '12px' }}>{disputedResult.rationale}</p>
              <a
                href={CONSOLE_URL}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-block',
                  color: 'var(--accent)',
                  fontWeight: 600,
                  fontSize: '13px',
                  textDecoration: 'none',
                }}
              >
                Inspect Case in Merchant Console →
              </a>
            </div>
          )}

          {error && <div style={{ color: 'var(--bad)', fontSize: '12px', marginTop: '8px' }}>{error}</div>}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button type="button" onClick={onClose} className="nav-link-btn">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

