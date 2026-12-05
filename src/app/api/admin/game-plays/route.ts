import { NextRequest, NextResponse } from 'next/server';
import { validateAdminRequest } from '@/lib/admin-auth';
import { listPlays, type GamePlayRow, type OrderLite } from '@/lib/game-plays';
import { parseVoucher } from '@/lib/game';
import { getOrderPromo } from '@/lib/order-notes';
import { getServiceRoleClient, isSupabaseConfigured } from '@/lib/supabase';
import { inMemoryOrders } from '@/lib/orders-store';
import { siteConfig } from '@/config/site';

export const dynamic = 'force-dynamic';

async function loadOrders(): Promise<OrderLite[]> {
  if (isSupabaseConfigured) {
    const db = getServiceRoleClient();
    if (db) {
      const { data, error } = await db
        .from('orders')
        .select(
          'public_code, client_name, client_phone, address, postal_code, city, address_extra, notes, total_cents, status, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(5000);
      if (!error && data) return data as OrderLite[];
      console.error('[GET /api/admin/game-plays] Orders error:', error);
    }
  }
  return inMemoryOrders;
}

const strip = ({ notes: _n, ...o }: OrderLite) => o; // eslint-disable-line @typescript-eslint/no-unused-vars
const phoneKey = (p?: string) => (p || '').replace(/\D/g, '').replace(/^33/, '0');

export async function GET(req: NextRequest) {
  if (!validateAdminRequest(req)) {
    return NextResponse.json({ error: 'Accès non autorisé' }, { status: 401 });
  }
  try {
    const [listed, orders] = await Promise.all([listPlays(), loadOrders()]);
    const { storage, error } = listed;
    // Seules les parties de la session en cours (les anciennes peuvent rester en mémoire serveur)
    const plays = listed.plays.filter((p) => parseVoucher(p.code));

    // Bon utilisé → commande (on garde la commande non annulée si plusieurs)
    const usedBy = new Map<string, OrderLite>();
    for (const o of orders) {
      const promo = getOrderPromo(o.notes);
      if (!promo) continue;
      const prev = usedBy.get(promo.code);
      if (!prev || (prev.status === 'cancelled' && o.status !== 'cancelled')) usedBy.set(promo.code, o);
    }
    const byCode = new Map(orders.map((o) => [o.public_code, o]));

    const rows: GamePlayRow[] = plays.map((p) => {
      const used = usedBy.get(p.code);
      const linked = p.order_code ? byCode.get(p.order_code) : undefined;
      return {
        ...p,
        source: 'play' as const,
        usedOrder: used ? strip(used) : null,
        linkedOrder: linked ? strip(linked) : null,
        sameIpCount: 0,
        sameEmailCount: 0,
        sameCustomerCount: 0,
      };
    });

    // Bons utilisés sans partie enregistrée (joués avant la mise en place de l'historique).
    // parseVoucher ne reconnaît que les bons de la session en cours : la remise à zéro les masque.
    const known = new Set(plays.map((p) => p.code));
    for (const [code, o] of usedBy) {
      if (known.has(code)) continue;
      const v = parseVoucher(code);
      if (!v) continue;
      const expires = new Date(v.expiresAt).getTime();
      rows.push({
        code: v.code,
        kind: v.kind,
        amount_cents: v.amountCents,
        // heure de jeu estimée (à 10 min près) : expiration − durée de validité
        played_at: new Date(expires - siteConfig.game.validityHours * 3_600_000).toISOString(),
        expires_at: v.expiresAt,
        ip: null,
        user_agent: null,
        city: null,
        region: null,
        country: null,
        postal_code: null,
        source: 'order',
        usedOrder: strip(o),
        linkedOrder: null,
        sameIpCount: 0,
        sameEmailCount: 0,
        sameCustomerCount: 0,
      });
    }

    // Détection d'abus : plusieurs parties depuis la même IP / pour le même client (téléphone)
    const ipCounts = new Map<string, number>();
    const emailCounts = new Map<string, number>();
    const custCounts = new Map<string, number>();
    const custOf = (r: GamePlayRow) => phoneKey((r.usedOrder || r.linkedOrder)?.client_phone);
    for (const r of rows) {
      if (r.ip) ipCounts.set(r.ip, (ipCounts.get(r.ip) || 0) + 1);
      if (r.email_key) emailCounts.set(r.email_key, (emailCounts.get(r.email_key) || 0) + 1);
      const c = custOf(r);
      if (c) custCounts.set(c, (custCounts.get(c) || 0) + 1);
    }
    for (const r of rows) {
      r.sameIpCount = r.ip ? ipCounts.get(r.ip) || 0 : 0;
      r.sameEmailCount = r.email_key ? emailCounts.get(r.email_key) || 0 : 0;
      const c = custOf(r);
      r.sameCustomerCount = c ? custCounts.get(c) || 0 : 0;
    }

    rows.sort((a, b) => b.played_at.localeCompare(a.played_at));
    return NextResponse.json({ plays: rows, storage, storageError: error ?? null });
  } catch (err) {
    console.error('[GET /api/admin/game-plays] Error:', err);
    return NextResponse.json({ error: 'Erreur récupération des parties' }, { status: 500 });
  }
}
