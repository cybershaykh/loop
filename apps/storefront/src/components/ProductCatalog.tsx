import { useMemo, useState, type ReactElement } from 'react';
import { formatMoney, storefrontApi, type CatalogProduct } from '../api.js';

interface ProductCatalogProps {
  readonly cartId: string;
  readonly onCartUpdated: (cart: import('@loop/shared').Cart) => void;
  readonly products: readonly CatalogProduct[];
  readonly categories: readonly string[];
  readonly onAskAgent: (productTitle: string) => void;
}

/**
 * Product-page equivalent: browse, filter and add to cart directly.
 * The same catalog feeds the shopping agent, so anything a shopper can
 * add here the agent can also find via `search_products`.
 */
export function ProductCatalog({
  cartId,
  onCartUpdated,
  products,
  categories,
  onAskAgent,
}: ProductCatalogProps): ReactElement {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [maxPrice, setMaxPrice] = useState<number | undefined>(undefined);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => (category === 'All' ? true : p.category === category))
      .filter((p) => (maxPrice === undefined ? true : p.priceCents <= maxPrice * 100))
      .filter((p) => {
        if (!q) return true;
        const hay = `${p.title} ${p.description} ${p.category} ${p.sku}`.toLowerCase();
        return q.split(/\s+/).every((tok) => hay.includes(tok));
      })
      .sort((a, b) => a.priceCents - b.priceCents);
  }, [products, query, category, maxPrice]);

  async function handleAdd(product: CatalogProduct) {
    setAdding(product.sku);
    setError(null);
    try {
      const updated = await storefrontApi.addToCart({ cartId, sku: product.sku, qty: 1 });
      onCartUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(null);
    }
  }

  return (
    <section className="catalog" aria-label="Products">
      <div className="catalog-header">
        <h2>Shop</h2>
        <span className="muted">{products.length} products · agent knows this catalog too</span>
      </div>

      <div className="catalog-filters">
        <input
          type="search"
          placeholder="Search products, e.g. waterproof, lamp, monitor…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search products"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Category"
        >
          <option value="All">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label className="price-filter">
          Under $
          <input
            type="number"
            min={0}
            placeholder="any"
            value={maxPrice === undefined ? '' : String(maxPrice)}
            onChange={(e) => setMaxPrice(e.target.value === '' ? undefined : Number(e.target.value))}
            aria-label="Max price in dollars"
          />
        </label>
      </div>

      {error && <div style={{ color: 'var(--bad)', margin: '8px 0' }}>{error}</div>}

      {visible.length === 0 ? (
        <p className="muted">No products match — try a broader search.</p>
      ) : (
        <div className="product-grid">
          {visible.map((p) => (
            <article key={p.sku} className="product-card">
              <img src={p.image} alt={p.title} loading="lazy" />
              <div className="product-card-body">
                <div className="product-card-top">
                  <h3>{p.title}</h3>
                  <strong>{formatMoney(p.priceCents)}</strong>
                </div>
                <p className="muted small">{p.description}</p>
                <div className="product-meta">
                  <span>{p.category}</span>
                  <span>★ {p.rating.toFixed(1)}</span>
                  <span className={p.inStock ? 'stock-ok' : 'stock-low'}>
                    {p.inStock ? `${p.stock} in stock` : 'Out of stock'}
                  </span>
                </div>
                <div className="product-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!p.inStock || adding === p.sku}
                    onClick={() => void handleAdd(p)}
                  >
                    {adding === p.sku ? 'Adding…' : 'Add to cart'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => onAskAgent(p.title)}
                    title="Ask the agent about this product"
                  >
                    Ask agent
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
