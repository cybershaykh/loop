import { useState, useRef, useEffect, type ReactElement } from 'react';
import type { Cart, ProductSummary } from '@loop/shared';
import { formatMoney, storefrontApi } from '../api.js';

interface ChatAssistantProps {
  readonly cart: Cart;
  readonly onCartUpdated: (cart: Cart) => void;
  readonly onStartFastlaneCheckout: () => void;
  readonly externalPrompt?: string | null;
}

interface Message {
  readonly id: string;
  readonly sender: 'user' | 'agent';
  readonly text: string;
  readonly toolCalls?: readonly {
    readonly tool: string;
    readonly args: Record<string, unknown>;
  }[];
  readonly products?: readonly ProductSummary[];
  readonly action?: 'checkout' | null;
}

const BENCHMARK_PROMPTS = [
  'Find a waterproof running jacket under $80',
  'Is the Arc Floor Lamp in stock? Add it to my cart',
  'Show me noise-cancelling headphones',
  'Recommend lightweight trekking poles for hiking',
];

export function ChatAssistant({
  cart,
  onCartUpdated,
  onStartFastlaneCheckout,
  externalPrompt,
}: ChatAssistantProps): ReactElement {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'm-welcome',
      sender: 'agent',
      text: 'Hello! I am your Loop shopping assistant. I can help you find products across our catalog and checkout seamlessly with PayPal Fastlane. What are you looking for today?',
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const sentExternal = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (externalPrompt && externalPrompt !== sentExternal.current) {
      if (loading) return;
      sentExternal.current = externalPrompt;
      const title = externalPrompt.split('::').slice(1).join('::') || externalPrompt;
      void handleSendMessage(`Tell me about the ${title}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt, loading]);

  async function handleSendMessage(text: string) {
    if (!text.trim() || loading) return;

    const userMessage: Message = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text,
    };
    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setLoading(true);

    try {
      await processAssistantTurn(text);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'agent',
          text: `I encountered an error processing your request: ${err instanceof Error ? err.message : String(err)}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function processAssistantTurn(userText: string) {
    const lower = userText.toLowerCase();

    // 1. Buy / Add to cart intent
    if (lower.includes('add') || lower.includes('buy') || lower.includes('perfect, buy it')) {
      let targetSku = 'SKU-JACKET-01';
      let title = 'StormPeak Waterproof Trail Running Jacket';

      if (lower.includes('lamp') || lower.includes('arc')) {
        targetSku = 'SKU-LAMP';
        title = 'Arc Floor Lamp';
      } else if (lower.includes('headphone')) {
        targetSku = 'SKU-HEADPHONES-01';
        title = 'AuraFlow ANC Wireless Headphones';
      } else if (lower.includes('boot')) {
        targetSku = 'SKU-BOOTS-01';
        title = 'Apex Waterproof Mountain Hiking Boots';
      } else if (lower.includes('pole')) {
        targetSku = 'SKU-POLES-01';
        title = 'Carbon Trek Pro Lightweight Trekking Poles';
      }

      // Tool Call: cart_add
      const updatedCart = await storefrontApi.addToCart({
        cartId: cart.id,
        sku: targetSku,
        qty: 1,
      });
      onCartUpdated(updatedCart);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'agent',
          text: `Added **${title}** to your cart! You can review your cart on the right and proceed with PayPal Fastlane.`,
          toolCalls: [
            {
              tool: 'cart_add',
              args: { cartId: cart.id, sku: targetSku, qty: 1 },
            },
          ],
        },
      ]);
      return;
    }

    // 2. Checkout intent
    if (lower.includes('checkout') || lower.includes('pay') || lower.includes('fastlane')) {
      if (cart.lines.length === 0) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            sender: 'agent',
            text: 'Your cart is empty right now. Let me find a product for you first!',
          },
        ]);
        return;
      }

      onStartFastlaneCheckout();
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'agent',
          text: 'Starting your accelerated checkout with PayPal Fastlane. Enter your email in the Fastlane card to verify your identity and confirm.',
          toolCalls: [
            {
              tool: 'checkout_start',
              args: { cartId: cart.id },
            },
          ],
        },
      ]);
      return;
    }

    // 3. Search query (Default path: search_products)
    const items = await storefrontApi.searchProducts({
      query: userText,
      limit: 3,
    });

    if (items.length === 0) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'agent',
          text: `I couldn't find any products matching "${userText}". Try searching for jackets, lamps, headphones, or boots.`,
          toolCalls: [
            {
              tool: 'search_products',
              args: { query: userText, limit: 3 },
            },
          ],
        },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        sender: 'agent',
        text: `I found ${items.length} matching product(s) in our catalog based on your request:`,
        toolCalls: [
          {
            tool: 'search_products',
            args: { query: userText, limit: 3 },
          },
        ],
        products: items,
      },
    ]);
  }

  async function handleAddProductFromCard(product: ProductSummary) {
    setLoading(true);
    try {
      const updated = await storefrontApi.addToCart({
        cartId: cart.id,
        sku: product.sku,
        qty: 1,
      });
      onCartUpdated(updated);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'agent',
          text: `Added **${product.title}** to your cart!`,
          toolCalls: [
            {
              tool: 'cart_add',
              args: { cartId: cart.id, sku: product.sku, qty: 1 },
            },
          ],
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="chat-panel" aria-label="Shopping Assistant">
      <div className="chat-header">
        <div>
          <h2>Loop Shopping Assistant</h2>
          <span>Powered by WebMCP & PayPal Fastlane</span>
        </div>
      </div>

      <div className="chat-messages" ref={scrollRef}>
        {messages.map((msg) => (
          <div key={msg.id} className={`message-bubble ${msg.sender}`}>
            <div>{msg.text}</div>

            {msg.toolCalls?.map((tc, i) => (
              <div key={i} className="tool-call-badge">
                ▸ {tc.tool}({JSON.stringify(tc.args)})
              </div>
            ))}

            {msg.products && msg.products.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                {msg.products.map((p) => (
                  <div key={p.sku} className="product-card-preview">
                    <img src={p.image} alt={p.title} />
                    <div className="product-card-info">
                      <h4>{p.title}</h4>
                      <p>{p.whyMatched}</p>
                      <div className="product-card-price">{formatMoney(p.priceCents)}</div>
                    </div>
                    <button
                      type="button"
                      className="btn-small"
                      onClick={() => void handleAddProductFromCard(p)}
                    >
                      + Add to Cart
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="message-bubble agent" style={{ fontStyle: 'italic', color: 'var(--muted)' }}>
            Thinking and querying commerce tools…
          </div>
        )}
      </div>

      <div className="prompt-chips">
        {BENCHMARK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="prompt-chip"
            onClick={() => void handleSendMessage(prompt)}
            disabled={loading}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="chat-input-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendMessage(inputValue);
        }}
      >
        <input
          type="text"
          placeholder="Ask for products, prices, or checkout…"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          disabled={loading}
        />
        <button type="submit" disabled={loading || !inputValue.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}

