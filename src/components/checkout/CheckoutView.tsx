'use client';

import { GAME_VOUCHER_KEY } from '@/lib/game-keys';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCart } from '@/stores/cart';
import { formatPrice } from '@/hooks/use-utils';
import { siteConfig } from '@/config/site';
import {
  isAlcoholItem,
  isAlcoholCurfewActive,
  getParisTime,
  ALCOHOL_LEGAL_NOTICES,
} from '@/lib/alcohol';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Sparkles,
  ShieldAlert,
  AlertTriangle,
  Clock,
  Ban,
  Truck,
  CreditCard,
  Banknote,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { mediaSrc } from '@/lib/media';

export default function CheckoutView() {
  const router = useRouter();
  const {
    items,
    mounted,
    updateQuantity,
    removeItem,
    clearCart,
    removeAlcoholItems,
    totalItems,
    subtotalCents,
    deliveryFeeCents: cartDeliveryFeeCents,
    isMinOrderReached,
    missingForMinOrderCents,
    isFreeDelivery,
    missingForFreeDeliveryCents,
    freeDeliveryProgress,
    hasAgeRestricted,
    hasAlcohol,
    alcoholItems,
    minOrderCents,
  } = useCart();

  // Curfew live state (Europe/Paris timezone: 22h - 6h)
  const [curfewActive, setCurfewActive] = useState(false);
  const [currentParisTime, setCurrentParisTime] = useState('');

  useEffect(() => {
    const updateCurfew = () => {
      setCurfewActive(isAlcoholCurfewActive());
      setCurrentParisTime(getParisTime().formatted);
    };
    updateCurfew();
    const interval = setInterval(updateCurfew, 10000);
    return () => clearInterval(interval);
  }, []);

  // Form State
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [address, setAddress] = useState('');
  const [postalCode, setPostalCode] = useState('42300');
  const [city, setCity] = useState('Roanne');
  const [addressExtra, setAddressExtra] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card'>('cash');
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  // Frais de livraison calculés selon l'adresse (zone de base + €/km au-delà)
  const [deliveryQuote, setDeliveryQuote] = useState<{
    feeCents: number;
    extraFeeCents?: number;
    extraKm: number;
    distanceKm: number | null;
    inZone: boolean;
    estimated: boolean;
    outOfRange?: boolean;
    maxKm?: number;
    approximate?: boolean;
  } | null>(null);
  // Communes matching the typed postal code (geo.api.gouv.fr), offered as suggestions for the city field
  const [communeOptions, setCommuneOptions] = useState<string[]>([]);
  const [isQuoteLoading, setIsQuoteLoading] = useState(false);

  useEffect(() => {
    if (!/^\d{5}$/.test(postalCode.trim()) || city.trim().length < 2) {
      setDeliveryQuote(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsQuoteLoading(true);
      try {
        const res = await fetch('/api/delivery-quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address,
            postal_code: postalCode,
            city,
            subtotal_cents: subtotalCents,
          }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (res.ok && data.quote) setDeliveryQuote(data.quote);
      } catch {
        // abandon silencieux : on garde le tarif de base
      } finally {
        if (!controller.signal.aborted) setIsQuoteLoading(false);
      }
    }, 700);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [address, postalCode, city, subtotalCents]);

  const deliveryFeeCents =
    totalItems === 0 ? 0 : deliveryQuote ? deliveryQuote.feeCents : cartDeliveryFeeCents;
  // Bon du jeu "Ticket à gratter" : prérempli depuis /jeu (localStorage) ou ?promo=
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<{ code: string; amountCents: number; expiresAt: string } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [isPromoChecking, setIsPromoChecking] = useState(false);

  const applyPromo = async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    setIsPromoChecking(true);
    setPromoError(null);
    try {
      const res = await fetch('/api/game/voucher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.voucher) throw new Error(data.error || 'Code promo invalide.');
      setPromo(data.voucher);
      setPromoInput(data.voucher.code);
    } catch (err: any) {
      setPromo(null);
      setPromoError(err.message || 'Code promo invalide.');
    } finally {
      setIsPromoChecking(false);
    }
  };

  useEffect(() => {
    let initial = '';
    try {
      initial = new URLSearchParams(window.location.search).get('promo') || '';
      if (!initial) {
        const saved = JSON.parse(localStorage.getItem(GAME_VOUCHER_KEY) || 'null');
        if (saved?.code && new Date(saved.expiresAt).getTime() > Date.now()) initial = saved.code;
      }
    } catch {
      // stockage indisponible
    }
    if (initial) {
      setPromoInput(initial);
      applyPromo(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const promoDiscountCents = promo ? Math.min(promo.amountCents, subtotalCents + deliveryFeeCents) : 0;
  const totalCents = subtotalCents + deliveryFeeCents - promoDiscountCents;

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Postal code is free: any commune around Roanne. Typing 5 digits looks up the matching communes
  // (official French API) and fills the city when there is only one.
  const handlePostalCodeChange = (raw: string) => {
    const val = raw.replace(/\D/g, '').slice(0, 5);
    setPostalCode(val);
    if (val.length !== 5) {
      setCommuneOptions([]);
      return;
    }
    fetch(`https://geo.api.gouv.fr/communes?codePostal=${val}&fields=nom,population&format=json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: { nom: string; population?: number }[]) => {
        // biggest commune first (42190 -> Charlieu, not Chandon)
        const sorted = [...(list || [])].sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
        const names = Array.from(new Set(sorted.map((c) => c.nom)));
        setCommuneOptions(names);
        if (names.length > 0) {
          setCity((current) => (names.some((n) => n.toLowerCase() === current.trim().toLowerCase()) ? current : names[0]));
        }
      })
      .catch(() => setCommuneOptions([]));
  };

  const isOutOfRange = Boolean(deliveryQuote?.outOfRange);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (totalItems === 0) {
      setErrorMessage('Votre panier est vide.');
      return;
    }

    if (!isMinOrderReached) {
      setErrorMessage(`Le minimum de commande est de ${formatPrice(minOrderCents)}.`);
      return;
    }

    if (hasAgeRestricted && !isAdultConfirmed) {
      setErrorMessage(
        hasAlcohol
          ? 'Veuillez certifier sur l’honneur être majeur(e) (18 ans ou plus) et confirmer que vous présenterez votre pièce d’identité originale au livreur.'
          : 'Veuillez certifier sur l’honneur être majeur(e) (18 ans ou plus).'
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        client_name: clientName,
        client_phone: clientPhone,
        address,
        postal_code: postalCode,
        city,
        address_extra: addressExtra,
        notes,
        payment_method: paymentMethod,
        is_adult_confirmed: isAdultConfirmed,
        honeypot,
        promo_code: promo?.code || '',
        items: items.map((i) => ({
          product_id: i.id,
          quantity: i.quantity,
        })),
      };

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.field === 'promo_code') {
          setPromo(null);
          setPromoError(data.error);
        }
        throw new Error(data.error || 'Une erreur est survenue lors de la commande.');
      }

      if (promo) {
        try {
          localStorage.removeItem(GAME_VOUCHER_KEY);
        } catch {
          // ignore
        }
      }

      // Jeton permettant au client d'annuler sa commande depuis la page de suivi
      if (data.cancel_token) {
        try {
          localStorage.setItem(`eleven_cancel_${data.public_code}`, data.cancel_token);
        } catch {
          // stockage indisponible (navigation privée) : pas d'annulation en ligne
        }
      }

      // Success: clear cart and redirect to confirmation
      clearCart();
      router.push(`/confirmation/${data.public_code}`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Une erreur est survenue. Veuillez vérifier vos informations.');
      setIsSubmitting(false);
    }
  };

  if (!mounted) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center pt-28">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-5 pt-32 pb-24 text-center">
        <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-white/5 text-white/40">
          <ShoppingBag className="h-12 w-12" />
        </div>
        <h1 className="font-display text-4xl tracking-wide text-white">
          VOTRE PANIER EST VIDE
        </h1>
        <p className="mt-3 text-sm text-text-muted">
          Ajoutez des boissons, snacks ou confiseries pour passer votre commande nocturne.
        </p>
        <Link
          href="/catalogue"
          className="btn-pill btn-pill-primary mt-8 inline-flex items-center gap-2 text-base font-bold"
        >
          <span>Découvrir le catalogue</span>
          <ArrowRight className="h-5 w-5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen pt-24 pb-28 md:pt-28 md:pb-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* ── Title ───────────────────────────── */}
        <div className="mb-8">
          <h1 className="font-display text-3xl tracking-wide text-white md:text-5xl">
            VOTRE COMMANDE
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Vérifiez vos articles et renseignez votre adresse de livraison à Roanne.
          </p>
        </div>

        {/* ── Error Banner ────────────────────── */}
        {errorMessage && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-error/30 bg-error/10 p-4 text-sm text-error">
            <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{errorMessage}</div>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-12">
          {/* ── LEFT: Cart Items Recap (5 cols) ─── */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-3xl border border-white/10 bg-surface-elevated p-5 md:p-6">
              <div className="mb-4 flex items-center justify-between border-b border-white/5 pb-3">
                <h2 className="font-display text-xl tracking-wide text-white flex items-center gap-2">
                  <ShoppingBag className="h-5 w-5 text-primary" />
                  RÉCAPITULATIF ({totalItems})
                </h2>
                <Link
                  href="/catalogue"
                  className="text-xs text-primary hover:underline font-semibold"
                >
                  + Ajouter d'autres produits
                </Link>
              </div>

              {/* Free delivery bar */}
              <div className="mb-5 rounded-2xl border border-white/5 bg-white/5 p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-white/90">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    {isFreeDelivery ? (
                      <strong className="text-primary">Livraison offerte sur votre commande !</strong>
                    ) : (
                      <span>
                        Plus que <strong className="text-white">{formatPrice(missingForFreeDeliveryCents)}</strong> pour la livraison offerte
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-white/50">{freeDeliveryProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
                    style={{ width: `${freeDeliveryProgress}%` }}
                  />
                </div>
              </div>

              {/* Items List */}
              <div className="divide-y divide-white/5 space-y-3">
                {items.map((item) => (
                  <div key={item.id} className="pt-3 first:pt-0 flex items-center gap-3">
                    <div className="h-14 w-14 flex-shrink-0 rounded-xl bg-black/40 p-1 flex items-center justify-center">
                      <img
                        src={mediaSrc(item.image)}
                        alt={item.name}
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="truncate text-xs font-semibold text-white sm:text-sm">
                        {item.name}
                      </h3>
                      {isAlcoholItem(item) && (
                        <div className="mt-0.5">
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            🔞 18+ Alcool • CNI requise
                          </span>
                        </div>
                      )}
                      <div className="mt-1 flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-primary">
                          {formatPrice(item.priceCents * item.quantity)}
                        </span>
                        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-2 py-0.5">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="p-1 text-white/60 hover:text-white"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="min-w-4 text-center font-mono text-xs font-bold text-white">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="p-1 text-white/60 hover:text-white"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="p-1 text-white/30 hover:text-error transition-colors"
                      aria-label="Supprimer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Price Totals */}
              <div className="mt-6 border-t border-white/10 pt-4 space-y-2 text-sm">
                <div className="flex justify-between text-text-muted">
                  <span>Sous-total</span>
                  <span className="font-mono text-white">{formatPrice(subtotalCents)}</span>
                </div>
                <div className="flex justify-between text-text-muted">
                  <span>
                    Frais de livraison
                    {deliveryQuote && (deliveryQuote.extraFeeCents ?? 0) > 0 && deliveryFeeCents > 0 && (
                      <span className="block text-[11px] text-white/40">
                        estimation, confirmée par message
                      </span>
                    )}
                  </span>
                  {isQuoteLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-white/50" />
                  ) : deliveryFeeCents === 0 ? (
                    <span className="font-semibold text-success">Offert</span>
                  ) : (
                    <span className="font-mono text-white">{formatPrice(deliveryFeeCents)}</span>
                  )}
                </div>
                {promo && (
                  <div className="flex justify-between text-success">
                    <span>🎟️ Bon du jeu</span>
                    <span className="font-mono">−{formatPrice(promoDiscountCents)}</span>
                  </div>
                )}

                {/* Code promo (ticket du jeu) */}
                <div className="pt-1">
                  {promo ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-success/30 bg-success/10 px-3 py-2 text-xs">
                      <span className="text-success font-semibold">Code {promo.code} appliqué</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPromo(null);
                          setPromoInput('');
                        }}
                        className="text-white/50 hover:text-white"
                      >
                        Retirer
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        placeholder="Code promo (ex. JEU-XXXX-…)"
                        className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/30 focus:border-primary focus:outline-none font-mono uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => applyPromo(promoInput)}
                        disabled={isPromoChecking || !promoInput.trim()}
                        className="rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
                      >
                        {isPromoChecking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Appliquer'}
                      </button>
                    </div>
                  )}
                  {promoError && <p className="mt-1 text-[11px] text-error">{promoError}</p>}
                  {!promo && Date.now() < new Date(siteConfig.game.endsAt).getTime() && (
                    <Link href="/jeu" className="mt-1 inline-block text-[11px] text-primary hover:underline">
                      🎰 Pas de code ? Tentez votre chance au ticket à gratter
                    </Link>
                  )}
                </div>

                <div className="border-t border-white/10 pt-3 flex justify-between font-display text-2xl text-white">
                  <span>TOTAL</span>
                  <span className="text-primary">{formatPrice(totalCents)}</span>
                </div>
              </div>

              {/* Minimum Order Alert */}
              {!isMinOrderReached && (
                <div className="mt-4 rounded-2xl border border-secondary/30 bg-secondary/10 p-3 text-center text-xs text-secondary">
                  Minimum de commande : <strong>{formatPrice(minOrderCents)}</strong>
                  <br />
                  Il manque <strong>{formatPrice(missingForMinOrderCents)}</strong> d'articles pour commander.
                </div>
              )}

              {/* Alcohol Notification in Recap */}
              {hasAlcohol && (
                <div className="mt-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span className="flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 text-amber-400 flex-shrink-0" />
                      <span className="text-amber-400 uppercase tracking-wide">
                        Vente d’alcool réglementée (18+)
                      </span>
                    </span>
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      Art. L. 3322-9
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-white/80 leading-relaxed">
                    Vente interdite entre 22h et 6h. Carte d’identité originale avec photo obligatoire lors de la livraison.
                  </p>
                </div>
              )}
            </div>

            {/* Quick Guarantees */}
            <div className="rounded-2xl border border-white/5 bg-surface-muted/50 p-4 text-xs text-text-muted space-y-2">
              <div className="flex items-center gap-2 text-white/80">
                <Truck className="h-4 w-4 text-primary" />
                <span>Livraison nocturne express à Roanne et communes proches.</span>
              </div>
              <div className="flex items-center gap-2 text-white/80">
                <CreditCard className="h-4 w-4 text-primary" />
                <span>Paiement sécurisé à la réception (Carte bancaire ou Espèces).</span>
              </div>
            </div>
          </div>

          {/* ── RIGHT: Checkout Form (7 cols) ───── */}
          <div className="lg:col-span-7">
            <form
              onSubmit={handleSubmit}
              className="rounded-3xl border border-white/10 bg-surface-elevated p-6 md:p-8 space-y-6"
            >
              {/* Anti-spam honeypot (hidden) */}
              <input
                type="text"
                name="honeypot"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                className="hidden"
                tabIndex={-1}
                autoComplete="off"
              />

              {/* ── Contact Section ──────────────── */}
              <div>
                <h3 className="font-display text-lg tracking-wide text-white mb-3">
                  1. COORDONNÉES
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-white/70 mb-1.5">
                      Nom et Prénom *
                    </label>
                    <input
                      type="text"
                      required
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Ex: Jean Dupont"
                      className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white placeholder-white/30 focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-white/70 mb-1.5">
                      Numéro de téléphone * (pour le livreur)
                    </label>
                    <input
                      type="tel"
                      required
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="Ex: 06 12 34 56 78"
                      className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white placeholder-white/30 focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* ── Address Section ──────────────── */}
              <div>
                <h3 className="font-display text-lg tracking-wide text-white mb-3">
                  2. ADRESSE DE LIVRAISON (ROANNE & AGGLO)
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-white/70 mb-1.5">
                      Adresse complète (Numéro et Rue) *
                    </label>
                    <input
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Ex: 14 rue de la République"
                      className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white placeholder-white/30 focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-white/70 mb-1.5">
                        Code Postal *
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        autoComplete="postal-code"
                        pattern="[0-9]{5}"
                        maxLength={5}
                        list="eleven-postal-codes"
                        value={postalCode}
                        onChange={(e) => handlePostalCodeChange(e.target.value)}
                        placeholder="Ex: 42300"
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-base sm:text-sm text-white placeholder-white/30 focus:border-primary focus:outline-none"
                      />
                      <datalist id="eleven-postal-codes">
                        <option value="42300">Roanne / Mably</option>
                        <option value="42120">Le Coteau / Commelle-Vernay / Perreux</option>
                        <option value="42153">Riorges</option>
                        <option value="42370">Renaison / Saint-Alban-les-Eaux</option>
                        <option value="42640">Saint-Romain-la-Motte</option>
                        <option value="42155">Villerest / Saint-Jean-Saint-Maurice</option>
                        <option value="42190">Charlieu</option>
                        <option value="42720">Pouilly-sous-Charlieu</option>
                        <option value="42460">Coutouvre / Lay</option>
                        <option value="42310">La Pacaudière</option>
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-white/70 mb-1.5">
                        Ville *
                      </label>
                      <input
                        type="text"
                        required
                        autoComplete="address-level2"
                        list="eleven-communes"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Ex: Mably"
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-base sm:text-sm text-white placeholder-white/30 focus:border-primary focus:outline-none"
                      />
                      <datalist id="eleven-communes">
                        {communeOptions.map((n) => (
                          <option key={n} value={n} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  {isOutOfRange && (
                    <div className="rounded-2xl border border-error/40 bg-error/10 px-4 py-3 text-xs text-error">
                      {deliveryQuote?.distanceKm != null ? (
                        <>
                          Votre adresse est à <strong>{String(deliveryQuote.distanceKm).replace('.', ',')} km</strong> de la
                          boutique : nous livrons jusqu&apos;à {deliveryQuote.maxKm ?? 30} km autour de Roanne.
                        </>
                      ) : (
                        <>Nous n&apos;arrivons pas à localiser cette adresse. Vérifiez le code postal et la commune.</>
                      )}
                    </div>
                  )}
                  {!isOutOfRange && deliveryQuote && !deliveryQuote.inZone && deliveryQuote.distanceKm != null && (
                    <p className="text-[11px] text-white/50">
                      📍 Au-delà de 8 km : à partir de 10 € selon la commune et la distance. Estimation : les frais de livraison vous
                      seront confirmés par message.
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-white/70 mb-1.5">
                      Complément d'adresse (Bâtiment, étage, code porte, interphone...)
                    </label>
                    <input
                      type="text"
                      value={addressExtra}
                      onChange={(e) => setAddressExtra(e.target.value)}
                      placeholder="Ex: Bâtiment B, 3ème étage, code A1234, interphone Dupont"
                      className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white placeholder-white/30 focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-white/70 mb-1.5">
                      Instructions particulières pour le livreur
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ex: Appelez-moi quand vous êtes en bas, ne sonnez pas svp."
                      className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white placeholder-white/30 focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* ── Payment Method Section ───────── */}
              <div>
                <h3 className="font-display text-lg tracking-wide text-white mb-3">
                  3. PAIEMENT À LA LIVRAISON
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-all ${
                      paymentMethod === 'cash'
                        ? 'border-primary bg-primary/10 text-white'
                        : 'border-white/10 bg-black/30 text-white/70 hover:border-white/20'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        paymentMethod === 'cash'
                          ? 'bg-primary text-black'
                          : 'bg-white/10 text-white'
                      }`}
                    >
                      <Banknote className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-semibold text-sm">Espèces</div>
                      <div className="text-xs text-text-muted">Préparez l'appoint si possible</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-all ${
                      paymentMethod === 'card'
                        ? 'border-primary bg-primary/10 text-white'
                        : 'border-white/10 bg-black/30 text-white/70 hover:border-white/20'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        paymentMethod === 'card'
                          ? 'bg-primary text-black'
                          : 'bg-white/10 text-white'
                      }`}
                    >
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-semibold text-sm">Carte bancaire</div>
                      <div className="text-xs text-text-muted">Terminal TPE sans contact</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* ── 18+ Age Verification & Alcohol Regulations ─────────── */}
              {hasAlcohol ? (
                <div className="space-y-4">
                  {/* 1. Notification Vente Interdite 22h - 6h (Prévention) */}
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
                        <Clock className="h-5 w-5" />
                      </div>
                      <div className="flex-1 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-bold uppercase tracking-wide text-amber-300 flex items-center gap-2">
                            <span>Vente interdite entre 22h et 6h</span>
                          </h4>
                          <span className="rounded-full bg-amber-500/20 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            Art. L. 3322-9 CSP
                          </span>
                        </div>

                        <p className="text-xs text-white/90 leading-relaxed">
                          Conformément à l’<strong>article L. 3322-9 du Code de la santé publique</strong>, la vente à emporter et la livraison à domicile de boissons alcooliques sont <strong>strictement interdites entre 22h00 et 06h00</strong>.
                        </p>

                        <div className="rounded-xl bg-black/40 p-3 border border-amber-500/20 text-xs">
                          <span className="font-semibold text-amber-200">Articles alcoolisés concernés dans votre panier :</span>
                          <ul className="mt-1 list-disc list-inside space-y-0.5 text-white/80">
                            {alcoholItems.map((item) => (
                              <li key={item.id}>
                                {item.name} <span className="text-white/40">({item.quantity}x)</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <p className="text-[11px] text-white/60">
                          Rappel réglementaire : Aucune boisson alcoolisée ne peut être remise en dehors des créneaux légaux autorisés.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 2. Notification Carte d'Identité Nécessaire */}
                  <div className="rounded-2xl border border-warning/40 bg-warning/10 p-5">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-warning/20 text-warning">
                        <ShieldAlert className="h-5 w-5" />
                      </div>
                      <div className="flex-1 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-bold uppercase tracking-wide text-warning flex items-center gap-1.5">
                            <span>Carte d’identité originale obligatoire</span>
                          </h4>
                          <span className="rounded-full bg-warning/20 border border-warning/30 px-2 py-0.5 text-[10px] font-bold text-warning">
                            18+ • Art. L. 3342-1 CSP
                          </span>
                        </div>

                        <p className="text-xs text-white/90 leading-relaxed">
                          La vente de boissons alcooliques est <strong>strictement interdite aux mineurs de moins de 18 ans</strong>.
                        </p>

                        <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs text-white/85 space-y-1.5">
                          <div className="font-semibold text-white flex items-center gap-1.5">
                            <span className="text-base">🪪</span> Contrôle de la carte d'identité par le livreur :
                          </div>
                          <p className="text-white/75 leading-relaxed">
                            Une <strong>pièce d’identité officielle physique originale avec photo</strong> (Carte Nationale d’Identité, Passeport ou Permis de conduire) vous sera <strong>obligatoirement demandée et vérifiée par le livreur</strong> avant la remise de votre commande. Les photos sur smartphone ou photocopies sont formellement refusées.
                          </p>
                          <div className="rounded-lg bg-amber-500/15 border border-amber-500/25 p-2 text-[11px] text-amber-200 font-medium">
                            ⚠️ En cas de non-présentation d’un original valide ou si le client est mineur, les boissons alcoolisées ne pourront en aucun cas être remises.
                          </div>
                        </div>

                        <label className="mt-3 flex items-start gap-2.5 cursor-pointer text-xs font-semibold text-white">
                          <input
                            type="checkbox"
                            required
                            checked={isAdultConfirmed}
                            onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                            className="h-4 w-4 mt-0.5 rounded border-white/20 bg-black text-primary focus:ring-primary"
                          />
                          <span className="leading-snug">
                            Je certifie sur l’honneur être majeur(e) (18 ans ou plus) et je m’engage à présenter ma pièce d’identité originale avec photo au livreur *
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              ) : hasAgeRestricted ? (
                <div className="rounded-2xl border border-warning/40 bg-warning/10 p-5">
                  <div className="flex items-start gap-3.5">
                    <ShieldAlert className="h-5 w-5 flex-shrink-0 text-warning mt-0.5" />
                    <div>
                      <div className="text-sm font-bold text-warning">
                        Vérification de la majorité (18 ans ou plus)
                      </div>
                      <p className="mt-1 text-xs text-white/80 leading-relaxed">
                        Votre panier comporte des produits réservés aux personnes majeures (18+). Une pièce d’identité originale pourra être exigée par le livreur lors de la livraison.
                      </p>
                      <label className="mt-3 flex items-center gap-2 cursor-pointer text-xs font-semibold text-white">
                        <input
                          type="checkbox"
                          required={hasAgeRestricted}
                          checked={isAdultConfirmed}
                          onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                          className="h-4 w-4 rounded border-white/20 bg-black text-primary focus:ring-primary"
                        />
                        <span>Je certifie sur l’honneur être majeur(e) (18 ans ou plus) *</span>
                      </label>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* ── Submit Button ────────────────── */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={!isMinOrderReached || isSubmitting || isOutOfRange}
                  className={`btn-pill btn-pill-primary w-full py-4 text-base font-bold shadow-glow flex items-center justify-center gap-2 ${
                    !isMinOrderReached || isSubmitting || isOutOfRange
                      ? 'opacity-40 cursor-not-allowed hover:scale-100 hover:shadow-none'
                      : ''
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Enregistrement de la commande...</span>
                    </>
                  ) : (
                    <>
                      <span>Confirmer ma commande • {formatPrice(totalCents)}</span>
                      <ArrowRight className="h-5 w-5" />
                    </>
                  )}
                </button>
                <p className="mt-3 text-center text-xs text-white/40">
                  En validant votre commande, vous acceptez nos CGV et notre politique de confidentialité.
                </p>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
