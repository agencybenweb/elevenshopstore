'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { Category, Product, StoreSettings } from '@/types/database';
import { useCart } from '@/stores/cart';
import { useSettings } from '@/stores/settings';
import { formatPrice } from '@/hooks/use-utils';
import { isAlcoholItem } from '@/lib/alcohol';
import VerticalCategoryRail from '@/components/catalogue/VerticalCategoryRail';
import {
  Search,
  X,
  Plus,
  Minus,
  Check,
  ShoppingBag,
  SlidersHorizontal,
  ShieldAlert,
  ArrowRight,
  Flame,
} from 'lucide-react';
import { mediaSrc } from '@/lib/media';

interface CatalogueViewProps {
  initialCategories: Category[];
  initialProducts: Product[];
  initialSettings?: StoreSettings;
}

function getProductGlowColor(p: Product): string {
  if (p.hero_bg_color) return p.hero_bg_color;

  const lower = (p.nom + ' ' + (p.category_id || '')).toLowerCase();

  // Monster & Energy specific glows
  if (lower.includes('monster') && lower.includes('strawberry')) return 'rgba(255, 51, 119, 0.40)';
  if (lower.includes('monster') && lower.includes('mango')) return 'rgba(0, 229, 255, 0.42)';
  if (lower.includes('monster') && lower.includes('pacific')) return 'rgba(255, 60, 110, 0.42)';
  if (lower.includes('monster') && lower.includes('peachy')) return 'rgba(255, 140, 90, 0.42)';
  if (lower.includes('monster') && lower.includes('white')) return 'rgba(180, 220, 255, 0.32)';
  if (lower.includes('monster') && (lower.includes('original') || lower.includes('noir'))) return 'rgba(0, 255, 102, 0.38)';
  if (lower.includes('monster') && lower.includes('monarch')) return 'rgba(255, 153, 51, 0.40)';
  if (lower.includes('monster')) return 'rgba(0, 255, 102, 0.32)';

  // Red Bull specific glows
  if (lower.includes('red bull') && (lower.includes('ruby') || (lower.includes('red') && lower.includes('edition')))) return 'rgba(255, 0, 77, 0.42)';
  if (lower.includes('red bull') && (lower.includes('yellow') || lower.includes('tropical'))) return 'rgba(250, 204, 21, 0.45)';
  if (lower.includes('red bull') && lower.includes('green')) return 'rgba(74, 222, 128, 0.45)';
  if (lower.includes('red bull') && lower.includes('winter')) return 'rgba(45, 212, 191, 0.42)';
  if (lower.includes('red bull') && lower.includes('ice')) return 'rgba(56, 189, 248, 0.45)';
  if (lower.includes('red bull') && lower.includes('sea blue')) return 'rgba(99, 102, 241, 0.45)';
  if (lower.includes('red bull') && lower.includes('apricot')) return 'rgba(251, 146, 60, 0.45)';
  if (lower.includes('red bull') && lower.includes('white')) return 'rgba(240, 245, 255, 0.30)';
  if (lower.includes('red bull')) return 'rgba(0, 153, 255, 0.38)';
  if (lower.includes('crazy tiger')) return 'rgba(249, 115, 22, 0.45)';
  if (lower.includes('ciao')) return 'rgba(236, 72, 153, 0.40)';

  // Takis & Snacks
  if (lower.includes('takis') && lower.includes('blue')) return 'rgba(0, 170, 255, 0.45)';
  if (lower.includes('takis') || lower.includes('fuego')) return 'rgba(255, 51, 0, 0.45)';
  if (lower.includes('doritos')) return 'rgba(255, 128, 0, 0.35)';
  if (lower.includes('chips')) return 'rgba(255, 215, 0, 0.30)';

  // Sodas
  if (lower.includes('coca')) return 'rgba(255, 26, 40, 0.40)';
  if (lower.includes('dr pepper') && lower.includes('coconut')) return 'rgba(0, 204, 180, 0.40)';
  if (lower.includes('dr pepper')) return 'rgba(180, 0, 50, 0.35)';
  if (lower.includes('sprite')) return 'rgba(0, 230, 118, 0.35)';
  if (lower.includes('fanta') || lower.includes('oasis')) return 'rgba(255, 140, 0, 0.35)';
  if (lower.includes('ice tea') || lower.includes('fuze')) return 'rgba(255, 179, 0, 0.35)';

  // Kinder, Glaces & Confiseries
  if (lower.includes('kinder')) return 'rgba(255, 140, 0, 0.40)';
  if (lower.includes('glace') || lower.includes('ice cream')) return 'rgba(255, 180, 80, 0.35)';
  if (lower.includes('haribo') || lower.includes('candy')) return 'rgba(255, 0, 128, 0.30)';
  if (lower.includes('chocolat')) return 'rgba(180, 100, 50, 0.30)';

  // Alcools & Bières
  if (lower.includes('desperados')) return 'rgba(255, 180, 0, 0.40)';
  if (lower.includes('heineken') || lower.includes('bière')) return 'rgba(0, 204, 68, 0.35)';
  if (lower.includes('vodka') || lower.includes('alcool')) return 'rgba(180, 220, 255, 0.35)';

  // Default by Category
  if (p.category_id === 'cat-energy') return 'rgba(0, 255, 128, 0.25)';
  if (p.category_id === 'cat-sodas') return 'rgba(255, 51, 85, 0.25)';
  if (p.category_id === 'cat-snacks') return 'rgba(255, 153, 0, 0.25)';
  if (p.category_id === 'cat-confiseries') return 'rgba(255, 0, 128, 0.25)';
  if (p.category_id === 'cat-alcool') return 'rgba(255, 180, 0, 0.25)';

  return 'rgba(255, 46, 99, 0.20)';
}

export default function CatalogueView({
  initialCategories,
  initialProducts,
  initialSettings,
}: CatalogueViewProps) {
  const { items, addItem, updateQuantity, removeItem, openDrawer, totalItems, totalCents } = useCart();
  const { settings } = useSettings(initialSettings);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'name'>('featured');
  const [recentAddedId, setRecentAddedId] = useState<string | null>(null);

  useEffect(() => {
    setProducts(initialProducts);
  }, [initialProducts]);

  // Live sync products on window focus or visibility change
  useEffect(() => {
    const refresh = async () => {
      try {
        const res = await fetch('/api/products');
        if (res.ok) {
          const data = await res.json();
          if (data.products && Array.isArray(data.products)) {
            setProducts(data.products);
          }
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  // Clean up any cart items if their product has been deleted from catalog
  useEffect(() => {
    if (products.length > 0 && items.length > 0) {
      const productIds = new Set(products.map((p) => p.id));
      for (const it of items) {
        if (!productIds.has(it.id)) {
          removeItem(it.id);
        }
      }
    }
  }, [products, items, removeItem]);

  const [activeCategory, setActiveCategory] = useState<string>('all');

  const productCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      if (p.category_id) {
        map[p.category_id] = (map[p.category_id] || 0) + 1;
      }
    }
    return map;
  }, [products]);

  // Filter & sort products
  const filteredProducts = useMemo(() => {
    let list = [...products];

    // Filter category
    if (selectedCategory !== 'all') {
      list = list.filter((p) => p.category_id === selectedCategory);
    }

    // Filter search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.nom.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      );
    }

    // Sort
    if (sortBy === 'price-asc') {
      list.sort((a, b) => a.price_cents - b.price_cents);
    } else if (sortBy === 'price-desc') {
      list.sort((a, b) => b.price_cents - a.price_cents);
    } else if (sortBy === 'name') {
      list.sort((a, b) => a.nom.localeCompare(b.nom));
    } else {
      // featured / default
      list.sort((a, b) => (b.is_featured ? 1 : 0) - (a.is_featured ? 1 : 0));
    }

    return list;
  }, [products, selectedCategory, searchQuery, sortBy]);

  const isAisleMode = selectedCategory === 'all' && !searchQuery.trim();

  const categoriesWithProducts = useMemo(() => {
    if (!isAisleMode) return [];
    return initialCategories
      .map((cat) => ({
        ...cat,
        products: filteredProducts.filter((p) => p.category_id === cat.id),
      }))
      .filter((cat) => cat.products.length > 0);
  }, [initialCategories, filteredProducts, isAisleMode]);

  // Scroll spy: tracks which category section is currently in view
  const isProgrammaticScrollRef = useRef(false);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isAisleMode) {
      setActiveCategory(selectedCategory);
      return;
    }

    const handleScroll = () => {
      if (isProgrammaticScrollRef.current) return;

      if (window.scrollY < 180) {
        setActiveCategory('all');
        return;
      }

      const threshold = window.scrollY + 220;
      let current = 'all';

      for (const cat of categoriesWithProducts) {
        const el = document.getElementById(`cat-section-${cat.id}`);
        if (el && el.offsetTop <= threshold) {
          current = cat.id;
        }
      }
      setActiveCategory(current);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [categoriesWithProducts, isAisleMode, selectedCategory]);

  // Smooth scroll; the scroll spy stays locked until the scroll really ends so the active chip/rail never flickers
  const scrollToY = (top: number) => {
    window.scrollTo({ top, behavior: 'smooth' });
    const unlock = () => {
      isProgrammaticScrollRef.current = false;
      window.removeEventListener('scrollend', unlock);
    };
    window.addEventListener('scrollend', unlock, { once: true });
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(unlock, 3000); // fallback for browsers without scrollend
  };

  const handleCategorySelect = (catId: string) => {
    isProgrammaticScrollRef.current = true;
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 900); // non-scrolling selections (filter mode); scrollToY extends the lock

    if (catId === 'all') {
      setSelectedCategory('all');
      setActiveCategory('all');
      scrollToY(0);
      return;
    }

    if (isAisleMode) {
      const el = document.getElementById(`cat-section-${catId}`);
      if (el) {
        // mobile: header + sticky category bar sit above the section title
        const offset = 110;
        const topOffset = el.getBoundingClientRect().top + window.scrollY - offset;
        scrollToY(topOffset);
        setActiveCategory(catId);
        return;
      }
    }

    setSelectedCategory(catId);
    setActiveCategory(catId);
  };

  const handleAddToCart = (product: Product) => {
    if (!product.is_available) return;
    addItem(
      {
        id: product.id,
        name: product.nom,
        slug: product.slug,
        priceCents: product.price_cents,
        image: product.image_url,
        isAgeRestricted: product.is_age_restricted,
        isAlcohol: isAlcoholItem(product),
        categoryId: product.category_id,
      },
      1,
      false // don't force open drawer every single click, just show feedback
    );
    setRecentAddedId(product.id);
    setTimeout(() => {
      setRecentAddedId(null);
    }, 1200);
  };

  const getItemQuantityInCart = (productId: string) => {
    const found = items.find((i) => i.id === productId);
    return found ? found.quantity : 0;
  };

  const renderProductCard = (p: Product) => {
    const qtyInCart = getItemQuantityInCart(p.id);
    const isRecentlyAdded = recentAddedId === p.id;

    return (
      <div
        key={p.id}
        className={`product-card group relative flex flex-col justify-between overflow-hidden p-3.5 sm:p-5 transition-all ${
          !p.is_available
            ? 'opacity-55 grayscale cursor-not-allowed'
            : 'hover:border-primary'
        }`}
      >
        {/* Badges */}
        <div className="absolute left-3 top-3 right-3 flex items-start justify-between z-10 pointer-events-none">
          {p.is_featured && p.is_available && (
            <span className="flex items-center gap-1 rounded-full bg-primary/20 backdrop-blur-md px-2 py-0.5 text-[10px] font-bold text-primary">
              <Flame className="h-3 w-3" />
              Top
            </span>
          )}
          {p.is_age_restricted && (
            <span className="flex items-center gap-0.5 rounded-full bg-error/20 backdrop-blur-md px-2 py-0.5 text-[10px] font-bold text-error ml-auto">
              <ShieldAlert className="h-3 w-3" />
              18+
            </span>
          )}
          {!p.is_available && (
            <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-[10px] font-bold text-white/80 border border-white/20">
              Épuisé
            </span>
          )}
        </div>

        {/* Product Image with Ambient Smoke / Glow */}
        <div className="relative mx-auto my-3 flex h-32 w-32 max-w-full items-center justify-center sm:h-44 sm:w-44">
          <div
            className="absolute -inset-1 rounded-full blur-2xl opacity-60 transition-all duration-500 group-hover:scale-115 group-hover:opacity-90 pointer-events-none"
            style={{
              background: `radial-gradient(circle at 50% 50%, ${getProductGlowColor(p)} 0%, transparent 70%)`,
            }}
          />

          <img
            src={mediaSrc(p.image_url)}
            alt={p.nom}
            className="relative z-10 h-full w-full object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.7)] transition-transform duration-300 group-hover:scale-105"
          />
        </div>

        {/* Info & Action */}
        <div className="flex flex-col justify-between flex-1">
          <div>
            <h3 className="line-clamp-2 text-xs font-semibold text-white sm:text-sm">
              {p.nom}
            </h3>
            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-text-muted sm:text-xs">
              {p.description}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between pt-2 border-t border-white/5">
            <div>
              <span className="font-mono text-sm font-bold text-primary sm:text-base">
                {formatPrice(p.price_cents)}
              </span>
            </div>

            {/* Add to Cart Actions */}
            {p.is_available ? (
              qtyInCart > 0 ? (
                <div className="flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5">
                  <button
                    onClick={() => updateQuantity(p.id, qtyInCart - 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
                    aria-label="Diminuer"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-4 text-center font-mono text-xs font-bold text-primary">
                    {qtyInCart}
                  </span>
                  <button
                    onClick={() => updateQuantity(p.id, qtyInCart + 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
                    aria-label="Augmenter"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => handleAddToCart(p)}
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full transition-all active:scale-95 ${
                    isRecentlyAdded
                      ? 'bg-primary text-black shadow-glow'
                      : 'bg-white/10 text-white hover:bg-primary hover:text-black'
                  }`}
                  aria-label={`Ajouter ${p.nom} au panier`}
                >
                  {isRecentlyAdded ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </button>
              )
            ) : (
              <span className="text-[11px] font-medium text-white/30">
                Indisponible
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen pt-24 pb-28 md:pt-28 md:pb-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* ── Page Header ─────────────────────── */}
        <div className="mb-8">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                Livraison de nuit 24h/24 à Roanne
              </div>
              <h1 className="font-display text-4xl tracking-wide text-white md:text-5xl">
                LE CATALOGUE
              </h1>
              <p className="mt-1 text-sm text-text-muted md:text-base">
                Boissons bien fraîches, confiseries, apéro et épicerie livrés chez vous en quelques minutes.
              </p>
            </div>

            {/* Quick Status Pill */}
            <div className="hidden md:flex items-center gap-3">
              <span className="text-xs text-text-muted">
                Minimum de commande :{' '}
                <strong className="text-white" suppressHydrationWarning>
                  {formatPrice(settings.min_order_cents)}
                </strong>
              </span>
              <span className="text-xs text-text-muted">•</span>
              <span className="text-xs text-text-muted">
                Livraison offerte dès{' '}
                <strong className="text-primary" suppressHydrationWarning>
                  {formatPrice(settings.free_delivery_above_cents)}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* ── Search & Filter Controls ────────── */}
        <div className="mb-6 flex items-center gap-2 pr-12 sm:pr-0 sm:gap-3 sm:justify-between">
          {/* Search bar */}
          <div className="relative flex-1 sm:max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un produit…"
              enterKeyHint="search"
              className="w-full rounded-full border border-white/10 bg-surface-elevated pl-11 pr-10 py-3 sm:py-2.5 text-base sm:text-sm text-white placeholder-white/40 transition-colors focus:border-primary focus:outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
                aria-label="Effacer la recherche"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Sort selector: round icon button on mobile (native picker), full select on larger screens */}
          <div className="relative flex shrink-0 items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-white/40 hidden sm:block" />
            <div
              aria-hidden
              className={`flex h-12 w-12 items-center justify-center rounded-full border bg-surface-elevated sm:hidden ${
                sortBy !== 'featured' ? 'border-primary/60 text-primary' : 'border-white/10 text-white/70'
              }`}
            >
              <SlidersHorizontal className="h-5 w-5" />
              {sortBy !== 'featured' && (
                <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-primary shadow-glow" />
              )}
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              aria-label="Trier les produits"
              className="absolute inset-0 h-12 w-12 cursor-pointer opacity-0 sm:static sm:h-auto sm:w-auto sm:opacity-100 rounded-full border border-white/10 bg-surface-elevated px-4 py-2 text-xs font-medium text-white transition-colors focus:border-primary focus:outline-none"
            >
              <option value="featured">Populaires en premier</option>
              <option value="price-asc">Prix : croissant</option>
              <option value="price-desc">Prix : décroissant</option>
              <option value="name">Nom (A-Z)</option>
            </select>
          </div>
        </div>

        {/* Unified Apple Liquid Glass Vertical Category Rail (Mobile & PC) */}
        <VerticalCategoryRail
          categories={initialCategories}
          totalProductsCount={initialProducts.length}
          activeCategory={activeCategory}
          onSelectCategory={handleCategorySelect}
          productCounts={productCounts}
        />

        {/* Main Products Container: full width reaching the natural right boundary of max-w-7xl */}
        <div className="min-w-0">
          {/* Filter mode pill notice */}
          {searchQuery.trim() && (
            <div className="mb-4 flex items-center justify-between text-xs text-text-muted">
              <span>
                <strong className="text-white">{filteredProducts.length}</strong>{' '}
                {filteredProducts.length > 1 ? 'résultats' : 'résultat'} pour « {searchQuery.trim()} »
              </span>
              <button onClick={() => setSearchQuery('')} className="font-bold text-primary">
                Effacer
              </button>
            </div>
          )}

          {selectedCategory !== 'all' && (
            <div className="mb-6 flex items-center justify-between rounded-2xl border border-primary/30 bg-primary/10 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <span>Rayon filtré :</span>
                <span className="text-primary font-bold">
                  {initialCategories.find((c) => c.id === selectedCategory)?.name || selectedCategory}
                </span>
              </div>
              <button
                onClick={() => handleCategorySelect('all')}
                className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
              >
                ✕ Voir tout le catalogue
              </button>
            </div>
          )}

          {/* Reference point: The top of the category products where the rail starts at scroll 0 */}
          <div id="catalogue-categories-start" className="h-0 w-0 -mt-2" />

          {filteredProducts.length === 0 ? (
            <div className="rounded-3xl border border-white/5 bg-surface-elevated p-12 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white/5 text-white/40">
                <Search className="h-8 w-8" />
              </div>
              <h3 className="font-display text-2xl tracking-wide text-white">
                AUCUN PRODUIT TROUVÉ
              </h3>
              <p className="mt-2 text-sm text-text-muted">
                Aucun résultat ne correspond à votre recherche. Essayez un autre terme ou réinitialisez les filtres.
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  handleCategorySelect('all');
                }}
                className="btn-pill btn-pill-outline mt-6 text-xs"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : isAisleMode ? (
            /* Continuous vertical aisle mode: grouped by category with headers */
            <div className="space-y-12">
              {categoriesWithProducts.map((cat) => (
                <section
                  key={cat.id}
                  id={`cat-section-${cat.id}`}
                  className="scroll-mt-28"
                >
                  <div className="flex items-center gap-2.5 pb-2.5 mb-4 border-b border-white/10">
                    <span className="text-2xl">{cat.icon}</span>
                    <h2 className="font-display text-xl tracking-wide text-white uppercase sm:text-2xl">
                      {cat.name}
                    </h2>
                    <span className="text-xs font-mono text-primary font-bold">
                      ({cat.products.length})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {cat.products.map(renderProductCard)}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            /* Single category filtered or active search query */
            <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {filteredProducts.map(renderProductCard)}
            </div>
          )}
        </div>
      </div>

      {/* ── Mobile Floating Cart Bar ──────────── */}
      {totalItems > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-40 md:hidden animate-in fade-in slide-in-from-bottom-4 duration-300">
          <button
            onClick={openDrawer}
            className="flex w-full items-center justify-between rounded-full bg-primary p-3.5 pl-5 pr-4 text-black shadow-2xl transition-transform active:scale-98"
          >
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5" />
              <span className="font-bold text-sm">
                {totalItems} {totalItems > 1 ? 'articles' : 'article'}
              </span>
              <span className="opacity-40">•</span>
              <span className="font-mono font-bold text-sm">
                {formatPrice(totalCents)}
              </span>
            </div>

            <div className="flex items-center gap-1 font-bold text-xs uppercase tracking-wider">
              <span>Voir le panier</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
