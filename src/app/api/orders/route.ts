import { NextRequest, NextResponse } from 'next/server';
import { orderFormSchema } from '@/lib/validation';
import { getProducts, getStoreSettings, PRODUCT_ID_ALIASES } from '@/lib/products';
import { sendTelegramOrderNotification } from '@/lib/telegram';
import { getServiceRoleClient, isSupabaseConfigured } from '@/lib/supabase';
import { saveInMemoryOrder } from '@/lib/orders-store';
import { Order, OrderItem } from '@/types/database';
import { ensureTelegramPollerStarted } from '@/lib/telegram-poller';
import { isAlcoholItem } from '@/lib/alcohol';
import { computeDeliveryQuote } from '@/lib/delivery-fee';
import { validateVoucher, promoTag, parseVoucher } from '@/lib/game';
import { linkPlayToOrder } from '@/lib/game-plays';
import { GAME_COOKIE } from '@/lib/game-keys';
import { createCancelToken } from '@/lib/order-token';

// Simple IP rate limit cache: IP -> timestamp[]
const ipRateLimits = new Map<string, number[]>();
const MAX_ORDERS_PER_WINDOW = 10;
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = ipRateLimits.get(ip) || [];
  const validTimestamps = timestamps.filter((t) => now - t < WINDOW_MS);

  if (validTimestamps.length >= MAX_ORDERS_PER_WINDOW) {
    return false;
  }

  validTimestamps.push(now);
  ipRateLimits.set(ip, validTimestamps);
  return true;
}

function generateOrderCode(): string {
  const letters = 'ELV';
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `${letters}-${digits}`;
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      '127.0.0.1';

    // 1. Rate limiting
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        {
          error:
            'Trop de commandes passées récemment depuis cette connexion. Veuillez patienter quelques minutes.',
        },
        { status: 429 }
      );
    }

    // 2. Parse JSON & Validate with Zod
    const body = await req.json();
    const parseResult = orderFormSchema.safeParse(body);

    if (!parseResult.success) {
      const issues = (parseResult.error as any).issues || (parseResult.error as any).errors || [];
      const firstError = issues[0]?.message || 'Données de commande invalides.';
      return NextResponse.json({ error: firstError, details: parseResult.error }, { status: 400 });
    }

    const input = parseResult.data;

    // 3. Honeypot check
    if (input.honeypot && input.honeypot.length > 0) {
      // Fake success for bots
      return NextResponse.json({
        success: true,
        public_code: 'ELV-0000',
      });
    }

    // 4. Fetch store settings
    const settings = await getStoreSettings();

    // Check store opening status
    if (!settings.is_open) {
      return NextResponse.json(
        {
          error:
            settings.open_message ||
            'Le service de livraison est actuellement fermé. Revenez très bientôt !',
        },
        { status: 400 }
      );
    }

    // 5. Postal code: any nearby commune is accepted, the delivery quote (step 9) refuses
    //    addresses beyond the max delivery radius.

    // 6. Recalculate ALL prices on the server from database / source of truth
    const allProducts = await getProducts();
    const productMap = new Map(allProducts.map((p) => [p.id, p]));
    const slugMap = new Map(allProducts.map((p) => [p.slug, p]));

    const validatedItems: OrderItem[] = [];
    let subtotalCents = 0;
    let hasAgeRestricted = false;
    let hasAlcohol = false;

    for (const item of input.items) {
      let resolvedId = item.product_id;
      if (PRODUCT_ID_ALIASES[resolvedId]) {
        resolvedId = PRODUCT_ID_ALIASES[resolvedId];
      }

      let product = productMap.get(resolvedId) || slugMap.get(resolvedId);

      // Fallback for legacy IDs starting with prod-
      if (!product && resolvedId.startsWith('prod-')) {
        const cleanSlug = resolvedId.replace(/^prod-/, '');
        product =
          slugMap.get(cleanSlug) ||
          productMap.get(`energy-${cleanSlug}`) ||
          productMap.get(`soda-${cleanSlug}`) ||
          productMap.get(`snack-${cleanSlug}`) ||
          productMap.get(`candy-${cleanSlug}`);
      }

      if (!product) {
        return NextResponse.json(
          { error: `Produit introuvable (ID: ${item.product_id}). Veuillez actualiser votre panier.` },
          { status: 400 }
        );
      }

      if (!product.is_available) {
        return NextResponse.json(
          {
            error: `Le produit « ${product.nom} » n'est plus disponible actuellement. Veuillez le retirer du panier.`,
          },
          { status: 400 }
        );
      }

      if (product.is_age_restricted || isAlcoholItem(product)) {
        hasAgeRestricted = true;
      }
      if (isAlcoholItem(product)) {
        hasAlcohol = true;
      }

      const itemTotal = product.price_cents * item.quantity;
      subtotalCents += itemTotal;

      validatedItems.push({
        product_id: product.id,
        product_name: product.nom,
        price_cents: product.price_cents,
        quantity: item.quantity,
      });
    }

    // 7. Check Age restriction confirmation
    if (hasAgeRestricted && !input.is_adult_confirmed) {
      return NextResponse.json(
        {
          error:
            'Des produits soumis à restriction d’âge (18+) sont présents dans votre commande. Vous devez certifier être majeur(e) et vous engager à présenter une pièce d’identité originale au livreur.',
        },
        { status: 400 }
      );
    }

    // 8. Check Minimum Order
    if (subtotalCents < settings.min_order_cents) {
      const minEuro = (settings.min_order_cents / 100).toFixed(2);
      const subEuro = (subtotalCents / 100).toFixed(2);
      return NextResponse.json(
        {
          error: `Le montant minimum de commande est de ${minEuro} €. Votre panier est actuellement de ${subEuro} €.`,
        },
        { status: 400 }
      );
    }

    // 9. Calculate Delivery Fee
    // Distance routière boutique → adresse : frais de base jusqu'à 8 km, puis prix par commune / paliers 10-12-15 €
    const quote = await computeDeliveryQuote({
      address: input.address,
      postalCode: input.postal_code,
      city: input.city,
      subtotalCents,
      baseFeeCents: settings.delivery_fee_cents,
      freeDeliveryAboveCents: settings.free_delivery_above_cents,
      allowedPostalCodes: settings.allowed_postal_codes,
      coords: input.lat !== undefined && input.lon !== undefined ? { lat: input.lat, lon: input.lon } : null,
    });
    if (quote.outOfRange) {
      return NextResponse.json(
        {
          error:
            quote.distanceKm !== null
              ? `Désolé, votre adresse est à ${String(quote.distanceKm).replace('.', ',')} km de la boutique : nous livrons jusqu'à ${quote.maxKm} km autour de Roanne.`
              : `Nous n'avons pas pu localiser cette adresse. Vérifiez le code postal et la commune, ou appelez-nous pour commander.`,
        },
        { status: 400 }
      );
    }
    if (quote.estimated) {
      console.warn(`[Orders] Distance non calculée pour ${input.postal_code} ${input.city} — frais de base appliqués.`);
    }
    const deliveryFeeCents = quote.feeCents;

    // 9b. Bon du jeu (vérifié : signature, expiration, usage unique)
    let promo: { code: string; amountCents: number } | null = null;
    if (input.promo_code) {
      const check = await validateVoucher(input.promo_code);
      if (!check.ok) {
        return NextResponse.json({ error: check.error, field: 'promo_code' }, { status: 400 });
      }
      const amountCents = Math.min(check.voucher.amountCents, subtotalCents + deliveryFeeCents);
      promo = { code: check.voucher.code, amountCents };
    }
    const totalCents = subtotalCents + deliveryFeeCents - (promo?.amountCents ?? 0);

    // 10. Generate public code and order object
    const publicCode = generateOrderCode();
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const createdAt = new Date().toISOString();

    const orderRecord: Order = {
      id: orderId,
      public_code: publicCode,
      client_name: input.client_name,
      client_phone: input.client_phone,
      address: input.address,
      postal_code: input.postal_code,
      city: input.city,
      address_extra: input.address_extra || '',
      // GPS link for the driver when the customer shared their position
      notes: [
        input.notes || '',
        input.lat !== undefined && input.lon !== undefined
          ? `📍 Position GPS du client : https://maps.google.com/?q=${input.lat.toFixed(6)},${input.lon.toFixed(6)}`
          : '',
        promo ? promoTag(promo.code, promo.amountCents) : '',
      ]
        .filter(Boolean)
        .join('\n'),
      payment_method: input.payment_method,
      subtotal_cents: subtotalCents,
      delivery_fee_cents: deliveryFeeCents,
      total_cents: totalCents,
      status: 'new',
      assigned_driver: null,
      telegram_sent: false,
      created_at: createdAt,
      items: validatedItems,
    };

    // 11. Send Telegram Notification
    let telegramSent = false;
    try {
      ensureTelegramPollerStarted();
      const telegramResult = await sendTelegramOrderNotification(orderRecord, validatedItems);
      telegramSent = telegramResult.success;
      if (!telegramResult.success) {
        console.warn(`[Order ${publicCode}] Telegram dispatch notice:`, telegramResult.error);
      }
    } catch (tErr) {
      console.error(`[Order ${publicCode}] Telegram exception:`, tErr);
    }

    orderRecord.telegram_sent = telegramSent;

    // 12. Save to database (Supabase if available, fallback in-memory)
    if (isSupabaseConfigured) {
      const serviceClient = getServiceRoleClient();
      if (serviceClient) {
        try {
          const { error: ordErr } = await serviceClient.from('orders').insert({
            id: orderRecord.id,
            public_code: orderRecord.public_code,
            client_name: orderRecord.client_name,
            client_phone: orderRecord.client_phone,
            address: orderRecord.address,
            postal_code: orderRecord.postal_code,
            city: orderRecord.city,
            address_extra: orderRecord.address_extra,
            notes: orderRecord.notes,
            payment_method: orderRecord.payment_method,
            subtotal_cents: orderRecord.subtotal_cents,
            delivery_fee_cents: orderRecord.delivery_fee_cents,
            total_cents: orderRecord.total_cents,
            status: orderRecord.status,
            telegram_sent: orderRecord.telegram_sent,
            created_at: orderRecord.created_at,
          });

          if (!ordErr) {
            // Insert order items
            const itemRows = validatedItems.map((it) => ({
              order_id: orderRecord.id,
              product_id: it.product_id,
              product_name: it.product_name,
              price_cents: it.price_cents,
              quantity: it.quantity,
            }));
            const { error: itemErr } = await serviceClient.from('order_items').insert(itemRows);
            if (itemErr) {
              console.warn('[Supabase] Retrying order_items insert with product_id null (FK fallback):', itemErr.message);
              const fallbackRows = validatedItems.map((it) => ({
                order_id: orderRecord.id,
                product_id: null,
                product_name: it.product_name,
                price_cents: it.price_cents,
                quantity: it.quantity,
              }));
              await serviceClient.from('order_items').insert(fallbackRows);
            }
          } else {
            console.error('[Supabase] Error inserting order:', ordErr);
            saveInMemoryOrder(orderRecord);
          }
        } catch (dbErr) {
          console.error('[Supabase] Exception inserting order:', dbErr);
          saveInMemoryOrder(orderRecord);
        }
      } else {
        saveInMemoryOrder(orderRecord);
      }
    } else {
      saveInMemoryOrder(orderRecord);
    }

    // Jeu : relie la partie jouée depuis ce navigateur à cette commande (panel admin)
    const gameCookie = req.cookies.get(GAME_COOKIE)?.value?.split('|')[0];
    const playedVoucher = gameCookie ? parseVoucher(gameCookie) : null;
    if (playedVoucher) await linkPlayToOrder(playedVoucher.code, publicCode);

    return NextResponse.json({
      success: true,
      public_code: publicCode,
      order: orderRecord,
      cancel_token: createCancelToken(orderRecord.id, publicCode),
    });
  } catch (err: any) {
    console.error('[POST /api/orders] Unexpected error:', err);
    return NextResponse.json(
      { error: 'Une erreur interne est survenue lors de l’enregistrement de votre commande.' },
      { status: 500 }
    );
  }
}
