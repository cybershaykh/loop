import type {
  Cart,
  CheckoutConfirmInput,
  CheckoutConfirmOutput,
  CheckoutSession,
  OrderStatusOutput,
  ProductSummary,
  SearchProductsInput,
  ShippingOption,
} from '@loop/shared';
import { API_BASE } from './config.js';

export interface CatalogProduct {
  readonly sku: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly priceCents: number;
  readonly currency: string;
  readonly image: string;
  readonly inStock: boolean;
  readonly stock: number;
  readonly rating: number;
}

export function formatMoney(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}

export const storefrontApi = {
  async listProducts(): Promise<{ products: CatalogProduct[]; categories: string[]; count: number }> {
    const res = await fetch(`${API_BASE}/commerce/products`);
    if (!res.ok) throw new Error('Failed to fetch catalog');
    const data = (await res.json()) as {
      products: CatalogProduct[];
      categories: string[];
      count: number;
    };
    return data;
  },

  async searchProducts(input: SearchProductsInput): Promise<ProductSummary[]> {
    const res = await fetch(`${API_BASE}/commerce/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    return data.items;
  },

  async getCart(cartId: string): Promise<Cart> {
    const res = await fetch(`${API_BASE}/commerce/cart/${encodeURIComponent(cartId)}`);
    if (!res.ok) throw new Error('Failed to get cart');
    return res.json();
  },

  async addToCart(input: { cartId?: string; sku: string; qty: number }): Promise<Cart> {
    const res = await fetch(`${API_BASE}/commerce/cart/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error('Failed to add to cart');
    return res.json();
  },

  async updateCart(input: { cartId: string; sku: string; qty: number }): Promise<Cart> {
    const res = await fetch(`${API_BASE}/commerce/cart/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error('Failed to update cart');
    return res.json();
  },

  async setShipping(input: { cartId: string; option: ShippingOption }): Promise<Cart> {
    const res = await fetch(`${API_BASE}/commerce/cart/shipping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error('Failed to update shipping');
    return res.json();
  },

  async startCheckout(cartId: string): Promise<CheckoutSession> {
    const res = await fetch(`${API_BASE}/commerce/checkout/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cartId }),
    });
    if (!res.ok) throw new Error('Failed to start checkout');
    return res.json();
  },

  async confirmCheckout(input: CheckoutConfirmInput & { paypalOrderId?: string }): Promise<CheckoutConfirmOutput> {
    const res = await fetch(`${API_BASE}/commerce/checkout/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? `Checkout confirmation failed (${res.status})`);
    }
    return res.json();
  },

  async getOrderStatus(orderId: string): Promise<OrderStatusOutput> {
    const res = await fetch(
      `${API_BASE}/commerce/orders/${encodeURIComponent(orderId)}/status`,
    );
    if (!res.ok) throw new Error('Failed to get order status');
    return res.json();
  },

  async disputeOrder(orderId: string, opts?: { buyerText?: string; shipmentScenario?: string }) {
    const res = await fetch(
      `${API_BASE}/commerce/orders/${encodeURIComponent(orderId)}/dispute`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts ?? {}),
      },
    );
    if (!res.ok) throw new Error('Failed to dispute order');
    return res.json();
  },

  async verifyLedger(orderId: string) {
    const res = await fetch(`${API_BASE}/ledger/${encodeURIComponent(orderId)}/verify`);
    if (!res.ok) throw new Error('Failed to verify ledger');
    return res.json();
  },
};

