/**
 * WebMCP Layer (PRD 4.5).
 *
 * Feature-detected progressive enhancement. Exposes the 8 commerce tools to in-browser
 * agents when running in a compatible browser (e.g. Chrome 149+ with modelContext enabled).
 *
 * Guaranteed fallback: the built-in conversational assistant runs identically in all browsers.
 */

import { API_BASE } from './config.js';

export interface WebMCPStatus {
  readonly supported: boolean;
  readonly active: boolean;
  readonly toolCount: number;
  readonly message: string;
}

export function registerWebMCPTools(): WebMCPStatus {
  if (typeof document === 'undefined') {
    return {
      supported: false,
      active: false,
      toolCount: 0,
      message: 'WebMCP: unavailable in SSR',
    };
  }

  // Feature detect per PRD 4.5: document.modelContext (navigator.modelContext is deprecated)
  const mc = 'modelContext' in document ? (document as unknown as { modelContext: unknown }).modelContext : null;

  if (!mc || typeof (mc as { registerTool?: unknown }).registerTool !== 'function') {
    return {
      supported: false,
      active: false,
      toolCount: 8,
      message: 'WebMCP: not supported in this browser (using built-in conversational agent)',
    };
  }

  const modelContext = mc as {
    registerTool: (tool: {
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
      execute: (input: unknown) => Promise<unknown>;
    }) => void;
  };

  try {
    // 1. search_products
    modelContext.registerTool({
      name: 'search_products',
      description: 'Search catalog products by natural language query, max price, and category',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          maxPrice: { type: 'integer' },
          category: { type: 'string' },
          limit: { type: 'integer', default: 5 },
        },
        required: ['query'],
      },
      execute: async (input) => {
        const res = await fetch(`${API_BASE}/commerce/search`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        return res.json();
      },
    });

    // 2. get_product
    modelContext.registerTool({
      name: 'get_product',
      description: 'Retrieve detailed record for a product SKU',
      inputSchema: {
        type: 'object',
        properties: { sku: { type: 'string' } },
        required: ['sku'],
      },
      execute: async (input: unknown) => {
        const sku = (input as { sku: string }).sku;
        const res = await fetch(`${API_BASE}/commerce/products/${encodeURIComponent(sku)}`);
        return res.json();
      },
    });

    // 3. cart_add
    modelContext.registerTool({
      name: 'cart_add',
      description: 'Add an item to the shopping cart',
      inputSchema: {
        type: 'object',
        properties: {
          cartId: { type: 'string' },
          sku: { type: 'string' },
          qty: { type: 'integer', minimum: 1, maximum: 10 },
        },
        required: ['sku', 'qty'],
      },
      execute: async (input) => {
        const res = await fetch(`${API_BASE}/commerce/cart/add`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        return res.json();
      },
    });

    // 4. cart_update
    modelContext.registerTool({
      name: 'cart_update',
      description: 'Update quantity of an item in the cart (qty 0 removes)',
      inputSchema: {
        type: 'object',
        properties: {
          cartId: { type: 'string' },
          sku: { type: 'string' },
          qty: { type: 'integer', minimum: 0, maximum: 10 },
        },
        required: ['cartId', 'sku', 'qty'],
      },
      execute: async (input) => {
        const res = await fetch(`${API_BASE}/commerce/cart/update`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        return res.json();
      },
    });

    // 5. cart_get
    modelContext.registerTool({
      name: 'cart_get',
      description: 'Retrieve current contents and totals for a cart',
      inputSchema: {
        type: 'object',
        properties: { cartId: { type: 'string' } },
        required: ['cartId'],
      },
      execute: async (input: unknown) => {
        const cartId = (input as { cartId: string }).cartId;
        const res = await fetch(`${API_BASE}/commerce/cart/${encodeURIComponent(cartId)}`);
        return res.json();
      },
    });

    // 6. cart_set_shipping_option
    modelContext.registerTool({
      name: 'cart_set_shipping_option',
      description: 'Select shipping option (standard or express)',
      inputSchema: {
        type: 'object',
        properties: {
          cartId: { type: 'string' },
          option: { type: 'string', enum: ['standard', 'express'] },
        },
        required: ['cartId', 'option'],
      },
      execute: async (input) => {
        const res = await fetch(`${API_BASE}/commerce/cart/shipping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        return res.json();
      },
    });

    // 7. checkout_start
    modelContext.registerTool({
      name: 'checkout_start',
      description: 'Generate an expiring checkout session for Fastlane inline handoff',
      inputSchema: {
        type: 'object',
        properties: { cartId: { type: 'string' } },
        required: ['cartId'],
      },
      execute: async (input) => {
        const res = await fetch(`${API_BASE}/commerce/checkout/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        return res.json();
      },
    });

    // 8. order_status
    modelContext.registerTool({
      name: 'order_status',
      description: 'Check status and tracking of an existing order',
      inputSchema: {
        type: 'object',
        properties: { orderId: { type: 'string' } },
        required: ['orderId'],
      },
      execute: async (input: unknown) => {
        const orderId = (input as { orderId: string }).orderId;
        const res = await fetch(
          `${API_BASE}/commerce/orders/${encodeURIComponent(orderId)}/status`,
        );
        return res.json();
      },
    });

    return {
      supported: true,
      active: true,
      toolCount: 8,
      message: 'WebMCP (experimental): 8 tools active via document.modelContext',
    };
  } catch (err) {
    return {
      supported: true,
      active: false,
      toolCount: 0,
      message: `WebMCP: registration failed (${err instanceof Error ? err.message : String(err)})`,
    };
  }
}

