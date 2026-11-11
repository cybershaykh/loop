import { useState, useRef, useCallback, type ReactElement } from 'react';
import type { Cart, CheckoutConfirmOutput, CheckoutSession } from '@loop/shared';
import { formatMoney, storefrontApi } from '../api.js';

/* ------------------------------------------------------------------ */
/*  PayPal JS SDK typings (minimal surface used by this component)    */
/* ------------------------------------------------------------------ */
interface PayPalButtonActions {
  readonly order: { readonly capture: () => Promise<unknown> };
}
interface PayPalApproveData {
  readonly orderID: string;
  readonly payerID?: string;
}
interface PayPalButtons {
  render: (selector: string) => Promise<void>;
  close: () => Promise<void>;
}
interface PayPalNamespace {
  Buttons: (opts: {
    style?: Record<string, unknown>;
    createOrder: () => Promise<string> | string;
    onApprove: (data: PayPalApproveData, actions: PayPalButtonActions) => Promise<void> | void;
    onCancel?: () => void;
    onError?: (err: unknown) => void;
  }) => PayPalButtons;
}

interface FastlaneCheckoutProps {
  readonly cart: Cart;
  readonly session: CheckoutSession;
  readonly onConfirmed: (order: CheckoutConfirmOutput) => void;
  readonly onCancel: () => void;
}

type PayPalStep = 'idle' | 'loading_sdk' | 'awaiting_approval' | 'capturing';

export function FastlaneCheckout({
  cart,
  session,
  onConfirmed,
  onCancel,
}: FastlaneCheckoutProps): ReactElement {
  const [email, setEmail] = useState('');
  const [isMember, setIsMember] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [expectedOtp, setExpectedOtp] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [authenticated, setAuthenticated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paypalStep, setPayPalStep] = useState<PayPalStep>('idle');
  const paypalButtonsRef = useRef<PayPalButtons | null>(null);

  // Address
  const [recipientName, setRecipientName] = useState('Alex Rivera');
  const [street, setStreet] = useState('742 Evergreen Terr');
  const [city, setCity] = useState('Oakland');
  const [stateCode, setStateCode] = useState('CA');
  const [postalCode, setPostalCode] = useState('94611');
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const emailValid = EMAIL_RE.test(email.trim());

  function handleEmailChange(next: string) {
    // Never auto-authenticate while typing — previous behaviour disabled the
    // input after the first character for any non-demo address.
    setEmail(next);
    setOtpSent(false);
    setExpectedOtp('');
    setOtpCode('');
    setAuthenticated(false);
    setIsMember(false);
    setError(null);
  }

  function handleSendOtp() {
    if (!emailValid) {
      setError('Enter a valid email address (e.g. you@example.com) to receive a verification code.');
      return;
    }
    // No real email is sent in the demo — surface the generated code in the
    // panel so the flow is testable end-to-end without an inbox.
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setExpectedOtp(code);
    setOtpSent(true);
    setOtpCode('');
    setIsMember(true);
    setError(null);
  }

  function handleVerifyOtp() {
    if (otpCode.trim() === expectedOtp && expectedOtp !== '') {
      setAuthenticated(true);
      setError(null);
    } else {
      setError(`Invalid code. The code shown for ${email} was ${expectedOtp}.`);
    }
  }

  /** Load the PayPal JS SDK script once, caching across re-renders. */
  const loadPayPalSDK = useCallback(async (clientId: string): Promise<PayPalNamespace> => {
    const w = window as unknown as { paypal?: PayPalNamespace };
    if (w.paypal) return w.paypal;

    await new Promise<void>((resolve, reject) => {
      const existing = document.querySelector('script[src*="paypal.com/sdk/js"]');
      if (existing) {
        // Script tag exists; if SDK is already on window we're done, otherwise
        // wait for the load event (it may still be loading).
        if (w.paypal) return void resolve();
        existing.addEventListener('load', () => void resolve());
        existing.addEventListener('error', () => void reject(new Error('PayPal JS SDK failed to load.')));
        return;
      }
      const s = document.createElement('script');
      s.async = true;
      s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&intent=capture`;
      s.addEventListener('load', () => void resolve());
      s.addEventListener('error', () =>
        void reject(new Error('Failed to load PayPal JS SDK. Check network or PAYPAL_CLIENT_ID.')),
      );
      document.head.appendChild(s);
    });

    if (!w.paypal) throw new Error('PayPal JS SDK loaded but window.paypal is undefined.');
    return w.paypal;
  }, []);

  async function handlePay() {
    setSubmitting(true);
    setError(null);

    try {
      const displaySnapshot = {
        cartLines: cart.lines.map((l) => ({ sku: l.sku, title: l.title, qty: l.qty, total: l.lineTotalCents })),
        shippingOption: cart.shippingOption,
        subtotalCents: cart.subtotalCents,
        totalCents: cart.totalCents,
        shippingAddress: { recipientName, street, city, state: stateCode, postalCode, country: 'US' },
        timestamp: new Date().toISOString(),
      };

      // Check PayPal mode: sandbox (real REST) or mock.
      const paypalCfg = (await fetch('/api/commerce/paypal/config').then((r) => r.json())) as {
        clientId: string;
        mode: string;
      };

      if (paypalCfg.mode === 'sandbox' && paypalCfg.clientId) {
        // ── Real PayPal Sandbox: create → approve (popup) → capture ──

        // 1. Load PayPal JS SDK
        setPayPalStep('loading_sdk');
        const paypal = await loadPayPalSDK(paypalCfg.clientId);

        // 2. Create order on the server (real Orders v2)
        const created = await fetch('/api/commerce/paypal/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amountCents: cart.totalCents, currency: cart.currency }),
        }).then(async (r) => {
          const d = (await r.json()) as { paypalOrderId?: string; error?: string };
          if (!r.ok) throw new Error(d.error ?? 'Failed to create PayPal order on server.');
          return d;
        });
        const paypalOrderId = created.paypalOrderId;
        if (!paypalOrderId) throw new Error('Server did not return a PayPal order id.');

        // 3. Show the PayPal approve button; buyer clicks → popup → approves
        setPayPalStep('awaiting_approval');

        // Wait one frame for React to render the #paypal-buttons-container div
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

        const approvedOrderId = await new Promise<string>((resolve, reject) => {
          const buttons = paypal.Buttons({
            style: { layout: 'vertical' },
            createOrder: () => paypalOrderId,
            onApprove: (data: PayPalApproveData) => {
              resolve(data.orderID);
            },
            onCancel: () => {
              reject(new Error('You cancelled the PayPal approval. Click "Pay with Fastlane" to try again.'));
            },
            onError: (err: unknown) => {
              reject(
                err instanceof Error
                  ? err
                  : new Error('PayPal SDK error during approval — see the browser console for details.'),
              );
            },
          });
          paypalButtonsRef.current = buttons;

          // Render into the container (the div is in the JSX below)
          void buttons.render('#paypal-buttons-container').catch((renderErr: unknown) => {
            reject(
              renderErr instanceof Error
                ? renderErr
                : new Error('Failed to render PayPal buttons.'),
            );
          });
        });

        // 4. Capture on the server with the approved order id
        setPayPalStep('capturing');
        const result = await storefrontApi.confirmCheckout({
          sessionId: session.sessionId,
          paymentToken: isMember ? 'fastlane_vaulted_card_tok_9918' : 'fastlane_single_use_tok_4412',
          paypalOrderId: approvedOrderId,
          buyerEmail: email,
          shippingAddress: { recipientName, street, city, state: stateCode, postalCode, country: 'US' },
          displaySnapshot,
        });

        onConfirmed(result);
      } else {
        // ── Mock mode: straight to confirm (no PayPal APIs) ──
        const result = await storefrontApi.confirmCheckout({
          sessionId: session.sessionId,
          paymentToken: isMember ? 'fastlane_vaulted_card_tok_9918' : 'fastlane_single_use_tok_4412',
          buyerEmail: email,
          shippingAddress: { recipientName, street, city, state: stateCode, postalCode, country: 'US' },
          displaySnapshot,
        });
        onConfirmed(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
      setPayPalStep('idle');
      // Clean up rendered buttons so a retry renders fresh ones
      if (paypalButtonsRef.current) {
        void paypalButtonsRef.current.close().catch(() => {});
        paypalButtonsRef.current = null;
      }
    }
  }

  return (
    <div className="fastlane-card" aria-label="PayPal Fastlane Checkout">
      <div className="fastlane-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="fastlane-badge">FASTLANE</span>
          <span style={{ fontWeight: 700, fontSize: '13px' }}>by PayPal</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', fontSize: '13px' }}
        >
          Cancel
        </button>
      </div>

      <div style={{ fontSize: '13px', color: 'var(--muted)' }}>
        Accelerated checkout — no password, no account required.
      </div>

      {error && <div style={{ color: 'var(--bad)', fontSize: '13px', fontWeight: 600 }}>{error}</div>}

      {/* Step 1: Email Identification (type freely — never disabled mid-typing) */}
      <div className="fastlane-step-box">
        <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>
          Email Address
        </label>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => handleEmailChange(e.target.value)}
            disabled={authenticated}
            aria-label="Email address"
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '6px',
              border: `1px solid ${email && !emailValid ? 'var(--bad)' : 'var(--line)'}`,
              background: 'var(--bg)',
              color: 'var(--fg)',
            }}
          />
          <button
            type="button"
            className="btn-small"
            onClick={handleSendOtp}
            disabled={authenticated || !emailValid}
            title={emailValid ? 'Send a verification code to this email' : 'Enter a valid email first'}
          >
            {otpSent ? 'Resend code' : 'Verify email'}
          </button>
        </div>
        {email && !emailValid && (
          <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--bad)' }}>
            Enter a valid email like you@example.com
          </div>
        )}
        {authenticated && (
          <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--accent)' }}>
            ✓ Email verified ({email})
          </div>
        )}
      </div>

      {/* Step 2: One-Time Passcode (code generated per send; shown as demo inbox) */}
      {otpSent && !authenticated && (
        <div className="fastlane-step-box" style={{ borderColor: 'var(--accent)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <label style={{ fontSize: '12px', fontWeight: 600 }}>
              Enter the 6-digit code sent to {email}
            </label>
            <span style={{ fontSize: '11px', color: 'var(--muted)' }}>Demo inbox (no real email sent)</span>
          </div>
          <div style={{ marginBottom: '8px', fontSize: '13px' }}>
            Verification code: <strong>{expectedOtp}</strong>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerifyOtp();
            }}
            style={{ display: 'flex', gap: '8px' }}
          >
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              aria-label="Verification code"
              style={{
                width: '120px',
                padding: '8px 10px',
                borderRadius: '6px',
                border: '1px solid var(--line)',
                textAlign: 'center',
                letterSpacing: '0.2em',
                fontWeight: 700,
                fontSize: '15px',
              }}
            />
            <button type="submit" className="btn-small">
              Verify code
            </button>
          </form>
        </div>
      )}

      {/* Step 3: Verified Shipping & Payment Details */}
      {authenticated && (
        <>
          <div className="fastlane-step-box">
            <div className="identity-row" style={{ marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600 }}>Shipping Destination</span>
              <span className="verified-pill">Fastlane Verified</span>
            </div>
            <div style={{ fontSize: '13px', lineHeight: 1.4 }}>
              <strong>{recipientName}</strong>
              <br />
              {street}
              <br />
              {city}, {stateCode} {postalCode}, US
            </div>
          </div>

          <div className="fastlane-step-box">
            <div className="identity-row">
              <span style={{ fontSize: '12px', fontWeight: 600 }}>Payment Method</span>
              <span className="verified-pill">Vaulted Card</span>
            </div>
            <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              <span style={{ background: '#1a1f71', color: '#fff', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                VISA
              </span>
              <span>•••• •••• •••• 4242 (Exp 09/28)</span>
            </div>
          </div>

          {/* Consent Capture Snapshot (PRD 4.6 & C6) */}
          <div className="consent-statement">
            By clicking <strong>Pay with Fastlane</strong>, you authorize payment of{' '}
            <strong>{formatMoney(cart.totalCents)}</strong> for {cart.lines.length} item(s).
            An immutable snapshot of this cart, shipping terms, and displayed pricing will be written
            to the tamper-evident Evidence Ledger.
          </div>

          {/* PayPal Buttons container — visible during sandbox approve step */}
          {paypalStep === 'awaiting_approval' && (
            <div className="fastlane-step-box" style={{ borderColor: 'var(--accent)' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '8px' }}>
                Approve Payment via PayPal Sandbox
              </div>
              <div style={{ fontSize: '12px', color: 'var(--muted)', marginBottom: '10px' }}>
                Click the PayPal button below to approve this sandbox order. A popup will open for you
                to log in with your <strong>PayPal sandbox buyer account</strong> and confirm.
              </div>
              <div id="paypal-buttons-container" style={{ minHeight: '55px' }} />
            </div>
          )}

          {paypalStep === 'capturing' && (
            <div className="fastlane-step-box" style={{ borderColor: 'var(--accent)' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--accent)' }}>
                ✓ Payment approved — capturing via PayPal Orders v2…
              </div>
            </div>
          )}

          <button
            type="button"
            className="btn-fastlane-checkout"
            onClick={() => void handlePay()}
            disabled={submitting || paypalStep === 'awaiting_approval'}
          >
            {paypalStep === 'loading_sdk'
              ? 'Loading PayPal SDK…'
              : paypalStep === 'awaiting_approval'
              ? 'Waiting for PayPal approval…'
              : paypalStep === 'capturing'
              ? 'Capturing via PayPal Orders v2…'
              : `Pay ${formatMoney(cart.totalCents)} with Fastlane`}
          </button>
        </>
      )}
    </div>
  );
}

