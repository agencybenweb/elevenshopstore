import { Order, OrderItem } from '@/types/database';
import { isAlcoholItem } from '@/lib/alcohol';
import { getOrderPromo, cleanOrderNotes } from '@/lib/order-notes';

// Server-safe price formatter (cannot use client-only hooks here)
function formatPrice(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',') + ' €';
}

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

export function isTelegramConfigured(): boolean {
  return Boolean(BOT_TOKEN && CHAT_ID);
}

export function formatOrderTelegramMessage(
  order: Order,
  items: OrderItem[],
  driverName?: string | null
): string {
  const itemsText = items
    .map(
      (i) =>
        `• <b>${i.quantity}×</b> ${escapeHtml(i.product_name)} (<i>${formatPrice(
          i.price_cents * i.quantity
        )}</i>)`
    )
    .join('\n');

  const paymentText =
    order.payment_method === 'cash'
      ? '💵 Espèces à la livraison'
      : '💳 Carte bancaire à la livraison';

  const cleanPhone = order.client_phone.replace(/\s+/g, '');
  const telLink = `<a href="tel:${cleanPhone}">${escapeHtml(order.client_phone)}</a>`;

  const encodedAddress = encodeURIComponent(
    `${order.address}, ${order.postal_code} ${order.city}`
  );
  const mapsLink = `<a href="https://www.google.com/maps/search/?api=1&query=${encodedAddress}">📍 ${escapeHtml(
    order.address
  )}, ${order.postal_code} ${escapeHtml(order.city)}</a>`;

  let statusHeader = `🚨 <b>NOUVELLE COMMANDE #${order.public_code}</b>`;
  if (order.status === 'new' && driverName) {
    // Order released back to the pool after a driver cancelled their claim
    statusHeader = `🔁 <b>COMMANDE #${order.public_code} À NOUVEAU DISPONIBLE</b>\n<i>Prise en charge annulée par ${escapeHtml(
      driverName
    )}</i>`;
  } else if ((order.status === 'taken' || order.status === 'delivering') && driverName) {
    statusHeader = `🛵 <b>COMMANDE #${order.public_code} PRISE EN CHARGE PAR ${escapeHtml(
      driverName.toUpperCase()
    )} (EN ROUTE)</b>`;
  } else if (order.status === 'arriving' && driverName) {
    statusHeader = `🏁 <b>COMMANDE #${order.public_code} — ${escapeHtml(
      driverName.toUpperCase()
    )} EST ARRIVÉ</b>`;
  } else if (order.status === 'cancelled') {
    statusHeader = `❌ <b>COMMANDE #${order.public_code} ANNULÉE PAR LE CLIENT</b>
<i>Ne pas livrer.</i>`;
  } else if (order.status === 'delivered') {
    statusHeader = `✅ <b>COMMANDE #${order.public_code} LIVRÉE PAR ${escapeHtml(
      (driverName || order.assigned_driver || 'LE LIVREUR').toUpperCase()
    )}</b>`;
  }

  const promo = getOrderPromo(order.notes);
  const promoLine = promo
    ? `\n🎟️ <b>Bon jeu ${promo.code} :</b> −${formatPrice(promo.amountCents)}`
    : '';

  let text = `${statusHeader}

🛒 <b>ARTICLES :</b>
${itemsText}

💰 <b>Sous-total :</b> ${formatPrice(order.subtotal_cents)}
🛵 <b>Frais de livraison :</b> ${
    order.delivery_fee_cents === 0
      ? '<b>OFFERT</b>'
      : formatPrice(order.delivery_fee_cents)
  }${promoLine}
💎 <b>TOTAL À RÉGLER : ${formatPrice(order.total_cents)}</b>
💳 <b>Mode de paiement :</b> ${paymentText}

👤 <b>Client :</b> ${escapeHtml(order.client_name)}
📞 <b>Téléphone :</b> ${telLink}
🏠 <b>Adresse :</b> ${mapsLink}`;

  if (order.address_extra) {
    text += `\n🏢 <b>Complément :</b> ${escapeHtml(order.address_extra)}`;
  }
  if (order.notes) {
    const cleanNotes = cleanOrderNotes(order.notes);
    if (cleanNotes) {
      text += `\n📝 <b>Remarques :</b> <i>${escapeHtml(cleanNotes)}</i>`;
    }
  }

  const hasAlcohol = items.some((i) =>
    isAlcoholItem({ name: i.product_name, id: i.product_id })
  );
  if (hasAlcohol) {
    text += `\n\n🔞 <b>ALCOOL DÉTECTÉ (18+) :</b>\n⚠️ <i>Contrôle de la carte d'identité originale obligatoire par le livreur !</i>`;
  }

  return text;
}

export function getInlineKeyboard(publicCode: string, status: string, driverName?: string | null) {
  if (status === 'new') {
    return {
      inline_keyboard: [
        [
          {
            text: '🛵 Prendre en charge',
            callback_data: `claim:${publicCode}`,
          },
        ],
      ],
    };
  }

  const unclaimButton = {
    text: '❌ Annuler la prise en charge',
    callback_data: `unclaim:${publicCode}`,
  };

  if (status === 'taken' || status === 'delivering') {
    return {
      inline_keyboard: [
        [
          {
            text: `🏁 Je suis arrivé (${driverName || 'Livreur'})`,
            callback_data: `arrive:${publicCode}`,
          },
        ],
        [unclaimButton],
      ],
    };
  }

  if (status === 'arriving') {
    return {
      inline_keyboard: [
        [
          {
            text: `✅ Marquer comme livrée (${driverName || 'Livreur'})`,
            callback_data: `deliver:${publicCode}`,
          },
        ],
        [unclaimButton],
      ],
    };
  }

  if (status === 'cancelled') {
    return {
      inline_keyboard: [
        [{ text: '❌ Commande annulée par le client', callback_data: `noop:${publicCode}` }],
      ],
    };
  }

  // delivered -> no active buttons
  return {
    inline_keyboard: [
      [
        {
          text: `✅ Livrée par ${driverName || 'Livreur'}`,
          callback_data: `noop:${publicCode}`,
        },
      ],
    ],
  };
}

export async function sendTelegramOrderNotification(
  order: Order,
  items: OrderItem[]
): Promise<{ success: boolean; messageId?: number; error?: string }> {
  if (!isTelegramConfigured()) {
    console.warn(
      `[Telegram] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not configured. Order #${order.public_code} saved without Telegram alert.`
    );
    return { success: false, error: 'Telegram environment variables missing' };
  }

  try {
    const text = formatOrderTelegramMessage(order, items);
    const replyMarkup = getInlineKeyboard(order.public_code, 'new');

    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: replyMarkup,
      }),
    });

    const data = await res.json();
    if (!data.ok) {
      console.error('[Telegram] API error:', data);
      return { success: false, error: data.description };
    }

    return { success: true, messageId: data.result.message_id };
  } catch (err: any) {
    console.error('[Telegram] Network error:', err);
    return { success: false, error: err?.message || 'Network error' };
  }
}

/** Alerte le groupe quand un client annule sa commande depuis le site */
export async function sendTelegramCancellationNotice(
  order: Order,
  items: OrderItem[],
  previousDriver?: string | null
): Promise<boolean> {
  if (!isTelegramConfigured()) return false;

  const itemsText = items
    .map((i) => `• ${i.quantity}× ${escapeHtml(i.product_name)}`)
    .join('\n');
  let text = `❌ <b>COMMANDE #${order.public_code} ANNULÉE PAR LE CLIENT</b>

👤 ${escapeHtml(order.client_name)} — ${escapeHtml(order.city)}
💎 ${formatPrice(order.total_cents)}`;
  if (itemsText) text += `
${itemsText}`;
  if (previousDriver) {
    text += `

🛵 <b>${escapeHtml(previousDriver)}</b>, la commande était prise en charge : ne pas livrer, retour en boutique.`;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT_ID, text, parse_mode: 'HTML' }),
    });
    const data = await res.json();
    return Boolean(data.ok);
  } catch (err) {
    console.error('[Telegram] Error sending cancellation notice:', err);
    return false;
  }
}

export async function updateTelegramOrderMessage(
  messageId: number,
  order: Order,
  items: OrderItem[],
  driverName?: string | null
): Promise<boolean> {
  if (!isTelegramConfigured()) return false;

  try {
    const text = formatOrderTelegramMessage(order, items, driverName);
    const replyMarkup = getInlineKeyboard(order.public_code, order.status, driverName);

    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        message_id: messageId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: replyMarkup,
      }),
    });

    const data = await res.json();
    return Boolean(data.ok);
  } catch (err) {
    console.error('[Telegram] Error editing message:', err);
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Commande personnalisée tapée à la main dans l'admin (téléphone, Snap, en boutique…) */
export interface CustomOrderInput {
  text: string;
  clientName?: string;
  phone?: string;
  address?: string;
}

export async function sendTelegramCustomOrder(input: CustomOrderInput): Promise<{ ok: boolean; error?: string }> {
  if (!isTelegramConfigured()) return { ok: false, error: 'Telegram non configuré' };

  const lines = [`📝 <b>COMMANDE PERSONNALISÉE</b>`, ''];
  if (input.clientName) lines.push(`👤 ${escapeHtml(input.clientName)}`);
  if (input.phone) lines.push(`📞 ${escapeHtml(input.phone)}`);
  if (input.address) lines.push(`📍 ${escapeHtml(input.address)}`);
  if (input.clientName || input.phone || input.address) lines.push('');
  lines.push(escapeHtml(input.text));
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date());
  lines.push('', `<i>Envoyée depuis l'admin à ${time}</i>`);

  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT_ID, text: lines.join('\n'), parse_mode: 'HTML' }),
    });
    const data = await res.json();
    return data.ok ? { ok: true } : { ok: false, error: data.description || 'Refusé par Telegram' };
  } catch (err) {
    console.error('[Telegram] Error sending custom order:', err);
    return { ok: false, error: 'Telegram injoignable' };
  }
}
