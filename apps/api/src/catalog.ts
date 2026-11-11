import type { ProductSummary, SearchProductsInput } from '@loop/shared';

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
  readonly tags: readonly string[];
}

/**
 * Seeded product catalog representing an outdoor, tech, home, and apparel merchant.
 * Designed to cleanly handle benchmark shopper prompts (PRD 4.4, C1):
 * - "waterproof running jacket under $80"
 * - "arc floor lamp"
 * - "noise cancelling headphones"
 * - "hiking boots"
 */
export const SEED_CATALOG: readonly CatalogProduct[] = [
  {
    sku: 'SKU-JACKET-01',
    title: 'StormPeak Waterproof Trail Running Jacket',
    description: 'Ultra-lightweight 2.5-layer breathable waterproof running jacket with taped seams, reflective trims, and packable hood.',
    category: 'Apparel',
    priceCents: 7_400,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1544441893-675973e31985?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['waterproof', 'running', 'jacket', 'raincoat', 'trail', 'outerwear', 'windbreaker', 'breathable'],
  },
  {
    sku: 'SKU-LAMP',
    title: 'Arc Floor Lamp',
    description: 'Mid-century modern brushed brass arc floor lamp with weighted marble base and warm linen drum shade.',
    category: 'Home & Living',
    priceCents: 12_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['lamp', 'floor lamp', 'arc', 'lighting', 'mid-century', 'brass', 'living room'],
  },
  {
    sku: 'SKU-HEADPHONES-01',
    title: 'AuraFlow ANC Wireless Headphones',
    description: 'Over-ear Bluetooth headphones with hybrid active noise cancellation, 40-hour battery life, and spatial audio support.',
    category: 'Electronics',
    priceCents: 14_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['headphones', 'wireless', 'bluetooth', 'noise cancelling', 'anc', 'audio', 'music'],
  },
  {
    sku: 'SKU-KETTLE-01',
    title: 'Precision Gooseneck Electric Kettle',
    description: 'Matte black stainless steel pour-over kettle with 1-degree temperature control and 60-minute hold function.',
    category: 'Home & Living',
    priceCents: 6_800,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['kettle', 'coffee', 'tea', 'electric kettle', 'kitchen', 'pour over'],
  },
  {
    sku: 'SKU-BOOTS-01',
    title: 'Apex Waterproof Mountain Hiking Boots',
    description: 'All-terrain nubuck leather hiking boots with Vibram outsoles, reinforced toe caps, and waterproof inner membrane.',
    category: 'Footwear',
    priceCents: 13_500,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1520639888713-7851133b1ed0?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['boots', 'hiking', 'waterproof', 'shoes', 'outdoor', 'trail', 'mountain'],
  },
  {
    sku: 'SKU-BACKPACK-01',
    title: 'Commuter Roll-Top Weatherproof Backpack 24L',
    description: 'Durable Cordura roll-top urban commuter pack with padded 16-inch laptop compartment and magnetic buckle closure.',
    category: 'Bags & Accessories',
    priceCents: 8_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['backpack', 'bag', 'commuter', 'roll top', 'laptop', 'waterproof', 'travel'],
  },
  {
    sku: 'SKU-KEYBOARD-01',
    title: 'KeyCraft Pro Mechanical Wireless Keyboard',
    description: '75% layout wireless mechanical keyboard with hot-swappable tactile switches, RGB backlighting, and aluminum frame.',
    category: 'Electronics',
    priceCents: 11_000,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['keyboard', 'mechanical', 'wireless', 'gaming', 'office', 'computer', 'typing'],
  },
  {
    sku: 'SKU-LANTERN-01',
    title: 'SolarBeam Rechargeable Camping Lantern',
    description: 'Collapsible solar-powered LED camping lantern with built-in 4400mAh power bank and emergency SOS strobe.',
    category: 'Outdoor',
    priceCents: 3_500,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1508873696983-2df5703bc20d?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['lantern', 'solar', 'camping', 'light', 'outdoor', 'emergency', 'power bank'],
  },
  {
    sku: 'SKU-WALLET-01',
    title: 'Slimline RFID-Blocking Leather Wallet',
    description: 'Full-grain vegetable-tanned leather minimalist card wallet with quick-access pull tab and RFID shielding.',
    category: 'Bags & Accessories',
    priceCents: 4_200,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1627123424574-724758594e93?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['wallet', 'leather', 'rfid', 'cards', 'minimalist', 'accessories', 'everyday carry'],
  },
  {
    sku: 'SKU-MUG-01',
    title: 'Terra Ceramic Double-Wall Insulated Mug 12oz',
    description: 'Ceramic-lined vacuum insulated stainless steel travel mug that keeps beverages hot for 6 hours without metallic aftertaste.',
    category: 'Home & Living',
    priceCents: 2_800,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['mug', 'travel mug', 'coffee', 'ceramic', 'insulated', 'tumbler'],
  },
  {
    sku: 'SKU-SMARTWATCH-01',
    title: 'PulseSync GPS Multisport Smartwatch',
    description: 'High-precision AMOLED fitness watch with optical heart rate monitor, route navigation, and 14-day battery life.',
    category: 'Electronics',
    priceCents: 18_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['watch', 'smartwatch', 'fitness', 'gps', 'running', 'heart rate', 'tracker'],
  },
  {
    sku: 'SKU-POLES-01',
    title: 'Carbon Trek Pro Lightweight Trekking Poles',
    description: 'Pair of 100% carbon fiber folding hiking poles with ergonomic cork grips and carbide tips (210g per pole).',
    category: 'Outdoor',
    priceCents: 6_200,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1486496572940-2bb2321f30ab?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['poles', 'trekking', 'hiking', 'carbon fiber', 'walking', 'trail'],
  },
  {
    sku: 'SKU-YOGA-01',
    title: 'EcoGrip Natural Tree Rubber Yoga Mat 5mm',
    description: 'Non-slip textured biodegradable rubber yoga mat with laser-etched alignment system and carrying strap.',
    category: 'Fitness',
    priceCents: 5_800,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1601925260368-ae2f83cf8b7f?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['yoga', 'mat', 'fitness', 'exercise', 'rubber', 'workout'],
  },
  {
    sku: 'SKU-JACKET-02',
    title: 'Alpine Down Ultralight Puffer Jacket',
    description: '800-fill responsible down jacket with water-resistant ripstop shell, packs down into its own chest pocket.',
    category: 'Apparel',
    priceCents: 15_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1548883354-7622d03aca27?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['jacket', 'puffer', 'down', 'winter', 'warm', 'lightweight', 'outerwear'],
  },
  {
    sku: 'SKU-SUNGLASSES-01',
    title: 'Aviator Polarized Bio-Acetate Sunglasses',
    description: 'Classic aviator frames crafted from plant-based acetate with scratch-resistant category 3 polarized lenses.',
    category: 'Bags & Accessories',
    priceCents: 4_800,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['sunglasses', 'polarized', 'eyewear', 'shades', 'summer', 'accessories'],
  },
  {
    sku: 'SKU-CHAIR-01',
    title: 'ErgoFlex Ergonomic Lumbar Task Chair',
    description: 'Breathable dual-mesh desk chair with dynamic self-adjusting lumbar support and 4D adjustable armrests.',
    category: 'Home & Living',
    priceCents: 21_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1580481077195-c3f8ed458899?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 12,
    rating: 4.5,
    tags: ['chair', 'desk chair', 'office', 'ergonomic', 'furniture', 'lumbar'],
  },
  {
    sku: 'SKU-RUNSHOES-01',
    title: 'Velocity Breathable Running Shoes',
    description: 'Featherlight knit running shoe with responsive foam and reflective night running accents.',
    category: 'Footwear',
    priceCents: 9_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 9,
    rating: 4.6,
    tags: ['running', 'shoes', 'runners', 'footwear', 'athletic', 'lightweight'],
  },
  {
    sku: 'SKU-SPEAKER-01',
    title: 'Orbit 360 Portable Bluetooth Speaker',
    description: 'Room-filling 360-degree speaker with deep bass, 18-hour battery, IPX7 waterproofing.',
    category: 'Electronics',
    priceCents: 7_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 14,
    rating: 4.4,
    tags: ['speaker', 'bluetooth', 'portable', 'audio', 'music', 'waterproof'],
  },
  {
    sku: 'SKU-WATCH-02',
    title: 'Meridian Classic Chronograph Watch',
    description: '316L steel case with sapphire crystal and Italian leather strap; water resistant to 5 ATM.',
    category: 'Bags & Accessories',
    priceCents: 16_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 6,
    rating: 4.7,
    tags: ['watch', 'chronograph', 'classic', 'fashion', 'accessories'],
  },
  {
    sku: 'SKU-LIGHT-02',
    title: 'Halo Smart LED Desk Light',
    description: 'Adjustable LED desk lamp with touch dimming, wireless charging base, and daylight modes.',
    category: 'Home & Living',
    priceCents: 5_400,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 20,
    rating: 4.3,
    tags: ['desk light', 'lamp', 'led', 'smart', 'office', 'lighting'],
  },
  {
    sku: 'SKU-TENT-01',
    title: 'Summit 2-Person Backpacking Tent',
    description: 'Ultralight two-person, three-season tent with dual vestibules and 2.4 kg trail weight.',
    category: 'Outdoor',
    priceCents: 18_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 5,
    rating: 4.8,
    tags: ['tent', 'camping', 'backpacking', 'outdoor', 'shelter'],
  },
  {
    sku: 'SKU-BOTTLE-01',
    title: 'Trail Insulated Steel Bottle 1L',
    description: 'Vacuum-insulated 1L bottle keeps drinks cold 24h / hot 12h with leakproof cap and carry loop.',
    category: 'Outdoor',
    priceCents: 3_200,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 30,
    rating: 4.5,
    tags: ['bottle', 'water bottle', 'insulated', 'hydration', 'outdoor'],
  },
  {
    sku: 'SKU-HOODIE-01',
    title: 'Cloudrest Heavyweight Hoodie',
    description: '400gsm brushed fleece hoodie with double-lined hood and kangaroo pocket.',
    category: 'Apparel',
    priceCents: 6_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 22,
    rating: 4.4,
    tags: ['hoodie', 'sweatshirt', 'fleece', 'casual', 'apparel'],
  },
  {
    sku: 'SKU-MONITOR-01',
    title: 'Vivid 27" 4K USB-C Monitor',
    description: '27-inch 4K IPS panel, 98% DCI-P3, USB-C 65W power delivery, height adjustable stand.',
    category: 'Electronics',
    priceCents: 34_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 4,
    rating: 4.6,
    tags: ['monitor', '4k', 'usb-c', 'display', 'office', 'computer'],
  },
  {
    sku: 'SKU-COOKWARE-01',
    title: 'ChefSelect 5-Piece Cookware Set',
    description: 'Tri-ply stainless cookware with stay-cool handles and induction compatibility.',
    category: 'Home & Living',
    priceCents: 14_500,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1584990347449-a2d4c72c6f4f?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 8,
    rating: 4.7,
    tags: ['cookware', 'pots', 'pans', 'kitchen', 'cooking'],
  },
  {
    sku: 'SKU-FITBAND-01',
    title: 'Stride Fitness Tracker Band',
    description: 'Heart-rate, SpO2, sleep and GPS run tracking with always-on display and 10-day battery.',
    category: 'Fitness',
    priceCents: 9_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 16,
    rating: 4.2,
    tags: ['fitness', 'tracker', 'band', 'running', 'health', 'gps'],
  },
  {
    sku: 'SKU-TOWEL-01',
    title: 'AquaLoft Quick-Dry Travel Towel',
    description: 'Microfibre fast-dry towel that packs to pocket size; anti-odour and 3x absorbent.',
    category: 'Outdoor',
    priceCents: 2_400,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1587563871167-1ee9c731aefb?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 40,
    rating: 4.1,
    tags: ['towel', 'travel', 'quick dry', 'camping', 'outdoor'],
  },
  {
    sku: 'SKU-CASE-01',
    title: 'MagSafe Clear Phone Case',
    description: 'Crystal-clear anti-scratch case with precise MagSafe alignment and raised camera guard.',
    category: 'Electronics',
    priceCents: 2_900,
    currency: 'USD',
    image: 'https://images.unsplash.com/photo-1601593346740-925612772716?w=500&auto=format&fit=crop&q=80',
    inStock: true,
    stock: 50,
    rating: 4.0,
    tags: ['phone case', 'iphone', 'magsafe', 'accessories', 'clear'],
  },
];

/**
 * Searches the catalog using natural language keyword matching and filters (PRD 4.4, C1).
 */
export function searchCatalog(input: SearchProductsInput): ProductSummary[] {
  const rawQuery = input.query.trim().toLowerCase();
  
  // Detect implicit price mentions like "under $80" or "under 80" in the text
  let effectiveMaxPrice = input.maxPrice;
  const priceMatch = rawQuery.match(/under\s+\$?(\d+)/i);
  if (priceMatch && priceMatch[1] && effectiveMaxPrice === undefined) {
    effectiveMaxPrice = parseInt(priceMatch[1], 10) * 100;
  }

  // Tokenize query words, stripping common words
  const stopWords = new Set(['a', 'an', 'the', 'in', 'on', 'at', 'for', 'with', 'under', 'is', 'me', 'i', 'need', 'want', 'looking']);
  const tokens = rawQuery
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stopWords.has(w));

  const scored: { product: CatalogProduct; score: number; whyMatched: string }[] = [];

  for (const product of SEED_CATALOG) {
    if (effectiveMaxPrice !== undefined && product.priceCents > effectiveMaxPrice) {
      continue;
    }
    if (input.category && product.category.toLowerCase() !== input.category.toLowerCase()) {
      continue;
    }

    const titleLower = product.title.toLowerCase();
    const descLower = product.description.toLowerCase();
    const catLower = product.category.toLowerCase();
    const tagsLower = product.tags.map((t) => t.toLowerCase());

    let matchCount = 0;
    const matchedTokens: string[] = [];

    // Exact full title or phrase match
    if (titleLower.includes(rawQuery)) {
      matchCount += 10;
      matchedTokens.push(rawQuery);
    }

    for (const token of tokens) {
      if (titleLower.includes(token)) {
        matchCount += 3;
        matchedTokens.push(token);
      } else if (tagsLower.some((t) => t.includes(token))) {
        matchCount += 2.5;
        matchedTokens.push(token);
      } else if (descLower.includes(token) || catLower.includes(token)) {
        matchCount += 1;
        matchedTokens.push(token);
      }
    }

    if (matchCount > 0 || tokens.length === 0) {
      const whyReasons: string[] = [];
      const distinctMatched = [...new Set(matchedTokens)];
      if (distinctMatched.length > 0) {
        whyReasons.push(`matches "${distinctMatched.slice(0, 3).join(', ')}"`);
      }
      if (effectiveMaxPrice !== undefined) {
        whyReasons.push(`under $${(effectiveMaxPrice / 100).toFixed(0)} budget`);
      }
      if (product.inStock) {
        whyReasons.push('in stock');
      }

      const score = Math.min(1.0, 0.4 + matchCount * 0.1);
      scored.push({
        product,
        score: Math.round(score * 100) / 100,
        whyMatched: whyReasons.length > 0 ? whyReasons.join(', ') : 'Relevance match',
      });
    }
  }

  // Sort descending by score, tiebreak on price
  scored.sort((a, b) => b.score - a.score || a.product.priceCents - b.product.priceCents);

  const limit = input.limit ?? 5;
  return scored.slice(0, limit).map((s) => ({
    sku: s.product.sku,
    title: s.product.title,
    priceCents: s.product.priceCents,
    currency: s.product.currency,
    image: s.product.image,
    inStock: s.product.inStock,
    score: s.score,
    whyMatched: s.whyMatched,
  }));
}

export function getCatalogProduct(sku: string): CatalogProduct | null {
  return SEED_CATALOG.find((p) => p.sku === sku) ?? null;
}

