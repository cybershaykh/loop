import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Cart, CheckoutConfirmOutput } from '@loop/shared';
import { storefrontApi, type CatalogProduct } from './api.js';
import { CONSOLE_URL } from './config.js';
import { CartDrawer } from './components/CartDrawer.js';
import { ChatAssistant } from './components/ChatAssistant.js';
import { OrderConfirmationModal } from './components/OrderConfirmationModal.js';
import { ProductCatalog } from './components/ProductCatalog.js';
import { registerWebMCPTools, type WebMCPStatus } from './webmcp.js';
import './styles.css';

const CART_ID_KEY = 'loop_cart_id';
const EMPTY_CART: Cart = {
  id: 'cart_main',
  lines: [],
  subtotalCents: 0,
  shippingOptions: ['standard', 'express'],
  shippingOption: 'standard',
  totalCents: 900,
  currency: 'USD',
};

export function App(): ReactElement {
  const [cart, setCart] = useState<Cart>(() => {
    const saved = localStorage.getItem(CART_ID_KEY);
    return saved ? { ...EMPTY_CART, id: saved } : EMPTY_CART;
  });
  /** Prefill from "Ask agent" on a product card; consumed by ChatAssistant. */
  const [agentPrompt, setAgentPrompt] = useState<string | null>(null);
  const agentPromptSeq = useRef(0);
  const [products, setProducts] = useState<readonly CatalogProduct[]>([]);
  const [categories, setCategories] = useState<readonly string[]>([]);
  const [webmcpStatus, setWebmcpStatus] = useState<WebMCPStatus>({
    supported: false,
    active: false,
    toolCount: 0,
    message: 'Detecting WebMCP…',
  });
  const [completedOrder, setCompletedOrder] = useState<CheckoutConfirmOutput | null>(null);

  useEffect(() => {
    // 1. Initialize WebMCP tools (PRD 4.5)
    const status = registerWebMCPTools();
    setWebmcpStatus(status);

    // 2. Persistent cart id + server-synced cart (survives refresh)
    localStorage.setItem(CART_ID_KEY, cart.id);
    void (async () => {
      try {
        const initialCart = await storefrontApi.getCart(cart.id);
        setCart(initialCart);
      } catch {
        // Fallback to local default cart
      }
      try {
        const catalog = await storefrontApi.listProducts();
        setProducts(catalog.products);
        setCategories(catalog.categories);
      } catch {
        // Catalog stays empty; chat still works via search.
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleCartUpdated(next: Cart) {
    setCart(next);
    localStorage.setItem(CART_ID_KEY, next.id);
  }

  function handleStartFastlane() {
    // Scrolls to or highlights cart checkout
    const cartEl = document.querySelector('.cart-panel');
    cartEl?.scrollIntoView({ behavior: 'smooth' });
  }

  function handleAskAgent(title: string) {
    agentPromptSeq.current += 1;
    setAgentPrompt(`${agentPromptSeq.current}::${title}`);
    // The chat sits above the grid; without this the click looks dead.
    requestAnimationFrame(() => {
      document.querySelector('.chat-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      document
        .querySelector('.chat-input-bar input')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  const totalItemsCount = cart.lines.reduce((n, l) => n + l.qty, 0);

  return (
    <div className="store-app">
      <header className="store-header">
        <div className="brand">
          <div className="logo-badge">L</div>
          <div className="brand-text">
            <h1>Loop Storefront</h1>
            <p>Agentic shopping assistant with PayPal Fastlane & WebMCP</p>
          </div>
        </div>

        <div className="header-actions">
          <div
            className={`webmcp-indicator ${webmcpStatus.active ? 'active' : ''}`}
            title={webmcpStatus.message}
          >
            {webmcpStatus.active ? '🟢 WebMCP Active (8 Tools)' : '⚪ WebMCP (Experimental Draft)'}
          </div>

          <a
            href={CONSOLE_URL}
            target="_blank"
            rel="noreferrer"
            className="nav-link-btn"
          >
            <span>🛡️ Merchant Console</span>
          </a>

          <div className="cart-toggle-btn">
            <span>Cart</span>
            <span className="cart-badge">{totalItemsCount}</span>
          </div>
        </div>
      </header>

      <div className="sandbox-banner">
        <span>⚠️ PayPal Sandbox Mode — No real money moves. Carrier and transactions are simulated.</span>
        <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Loop Closed-Loop Demo
        </span>
      </div>

      <main className="main-layout">
        <ChatAssistant
          cart={cart}
          onCartUpdated={handleCartUpdated}
          onStartFastlaneCheckout={handleStartFastlane}
          externalPrompt={agentPrompt}
        />

        <CartDrawer
          cart={cart}
          onCartUpdated={handleCartUpdated}
          onOrderPlaced={setCompletedOrder}
        />
      </main>

      <ProductCatalog
        cartId={cart.id}
        onCartUpdated={handleCartUpdated}
        products={products}
        categories={categories}
        onAskAgent={handleAskAgent}
      />

      {completedOrder && (
        <OrderConfirmationModal
          order={completedOrder}
          onClose={() => setCompletedOrder(null)}
        />
      )}
    </div>
  );
}

