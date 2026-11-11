import { useState, type ReactElement } from 'react';
import type { Cart, CheckoutConfirmOutput, CheckoutSession, ShippingOption } from '@loop/shared';
import { formatMoney, storefrontApi } from '../api.js';
import { FastlaneCheckout } from './FastlaneCheckout.js';

interface CartDrawerProps {
  readonly cart: Cart;
  readonly onCartUpdated: (cart: Cart) => void;
  readonly onOrderPlaced: (order: CheckoutConfirmOutput) => void;
}

export function CartDrawer({
  cart,
  onCartUpdated,
  onOrderPlaced,
}: CartDrawerProps): ReactElement {
  const [checkoutSession, setCheckoutSession] = useState<CheckoutSession | null>(null);
  const [startingCheckout, setStartingCheckout] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleQtyChange(sku: string, currentQty: number, delta: number) {
    const nextQty = Math.max(0, currentQty + delta);
    try {
      const updated = await storefrontApi.updateCart({
        cartId: cart.id,
        sku,
        qty: nextQty,
      });
      onCartUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleShippingChange(option: ShippingOption) {
    try {
      const updated = await storefrontApi.setShipping({
        cartId: cart.id,
        option,
      });
      onCartUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleStartCheckout() {
    setStartingCheckout(true);
    setError(null);
    try {
      const session = await storefrontApi.startCheckout(cart.id);
      setCheckoutSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStartingCheckout(false);
    }
  }

  return (
    <div className="cart-panel" aria-label="Shopping Cart">
      <h3>
        <span>Your Cart</span>
        <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 'normal' }}>
          {cart.lines.reduce((n, l) => n + l.qty, 0)} item(s)
        </span>
      </h3>

      {error && <div style={{ color: 'var(--bad)', fontSize: '12px' }}>{error}</div>}

      {cart.lines.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '30px 10px', color: 'var(--muted)' }}>
          Your cart is empty. Ask the Shopping Assistant to find products or click a prompt!
        </div>
      ) : (
        <>
          <div className="cart-items-list">
            {cart.lines.map((item) => (
              <div key={item.sku} className="cart-item-row">
                <div className="cart-item-info">
                  <h5>{item.title}</h5>
                  <span>{formatMoney(item.unitPriceCents)} each</span>
                </div>
                <div className="cart-qty-controls">
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() => void handleQtyChange(item.sku, item.qty, -1)}
                    aria-label="Decrease quantity"
                  >
                    -
                  </button>
                  <span style={{ minWidth: '20px', textAlign: 'center', fontWeight: 600 }}>{item.qty}</span>
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() => void handleQtyChange(item.sku, item.qty, 1)}
                    aria-label="Increase quantity"
                  >
                    +
                  </button>
                </div>
                <div style={{ fontWeight: 700, minWidth: '60px', textAlign: 'right' }}>
                  {formatMoney(item.lineTotalCents)}
                </div>
              </div>
            ))}
          </div>

          <div className="shipping-picker">
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--muted)' }}>
              SHIPPING METHOD
            </span>
            <div
              className={`shipping-option-row ${cart.shippingOption === 'standard' ? 'selected' : ''}`}
              onClick={() => void handleShippingChange('standard')}
              role="button"
              tabIndex={0}
            >
              <div>
                <strong>Standard Shipping</strong>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>3-5 business days</div>
              </div>
              <strong>$9.00</strong>
            </div>

            <div
              className={`shipping-option-row ${cart.shippingOption === 'express' ? 'selected' : ''}`}
              onClick={() => void handleShippingChange('express')}
              role="button"
              tabIndex={0}
            >
              <div>
                <strong>Express Tracked</strong>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>1-2 business days</div>
              </div>
              <strong>$19.00</strong>
            </div>
          </div>

          <div className="order-summary-box">
            <div className="summary-row">
              <span className="muted">Subtotal</span>
              <span>{formatMoney(cart.subtotalCents)}</span>
            </div>
            <div className="summary-row">
              <span className="muted">Estimated Shipping</span>
              <span>
                {formatMoney(
                  cart.shippingOption === 'express' ? 1900 : cart.shippingOption === 'standard' ? 900 : 0,
                )}
              </span>
            </div>
            <div className="summary-row total">
              <span>Estimated Total</span>
              <span>{formatMoney(cart.totalCents)}</span>
            </div>
          </div>

          {checkoutSession === null ? (
            <button
              type="button"
              className="btn-fastlane-checkout"
              onClick={() => void handleStartCheckout()}
              disabled={startingCheckout}
            >
              {startingCheckout ? 'Generating session…' : '⚡ Checkout with Fastlane'}
            </button>
          ) : (
            <FastlaneCheckout
              cart={cart}
              session={checkoutSession}
              onConfirmed={(order) => {
                setCheckoutSession(null);
                onOrderPlaced(order);
              }}
              onCancel={() => setCheckoutSession(null)}
            />
          )}
        </>
      )}
    </div>
  );
}

