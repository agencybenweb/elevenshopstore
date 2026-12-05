/**
 * ══════════════════════════════════════════════
 *  ELEVEN SHOP — Historique des parties du jeu (/jeu)
 * ══════════════════════════════════════════════
 *
 * Chaque partie est enregistrée dans la table Supabase `game_plays`
 * (voir supabase/migration_game_plays.sql). Tant que la table n'existe pas
 * (ou sans Supabase en local), on se rabat sur une liste en mémoire et on écrit
 * la partie dans les logs serveur — le jeu continue de fonctionner dans tous les cas.
 */
import { getServiceRoleClient, isSupabaseConfigured } from '@/lib/supabase';
import type { Voucher } from '@/lib/game';
import type { Order } from '@/types/database';

export interface GamePlay {
  code: string;
  kind: Voucher['kind'];
  amount_cents: number;
  played_at: string;
  expires_at: string;
  email?: string | null; // adresse saisie pour jouer
  email_key?: string | null; // adresse normalisée (unicité)
  ip: string | null;
  user_agent: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  postal_code: string | null;
  order_code?: string | null;
  order_linked_at?: string | null;
}

export type PlayStorage = 'supabase' | 'memory';

declare global {
  // eslint-disable-next-line no-var
  var __ELEVEN_GAME_PLAYS__: GamePlay[] | undefined;
}
const memoryPlays: GamePlay[] = (global.__ELEVEN_GAME_PLAYS__ ??= []);

function client() {
  return isSupabaseConfigured ? getServiceRoleClient() : null;
}

function decodeHeader(v: string | null): string | null {
  if (!v) return null;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** Infos d'identification disponibles sur la requête (IP, navigateur, géoloc Vercel) */
export function requestFingerprint(headers: Headers) {
  return {
    ip:
      headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      headers.get('x-real-ip') ||
      '127.0.0.1',
    user_agent: headers.get('user-agent')?.slice(0, 400) || null,
    city: decodeHeader(headers.get('x-vercel-ip-city')),
    region: headers.get('x-vercel-ip-country-region'),
    country: headers.get('x-vercel-ip-country'),
    postal_code: headers.get('x-vercel-ip-postal-code'),
  };
}

/** Enregistre une partie. Ne lève jamais d'erreur. */
export async function recordPlay(play: GamePlay): Promise<PlayStorage> {
  const db = client();
  if (db) {
    try {
      const { error } = await db.from('game_plays').insert(play);
      if (!error) return 'supabase';
      console.error('[GamePlays] Insert error (table game_plays créée ?):', error.message);
    } catch (err) {
      console.error('[GamePlays] Insert exception:', err);
    }
  }
  memoryPlays.unshift(play);
  if (memoryPlays.length > 2000) memoryPlays.length = 2000;
  // Trace dans les logs Vercel pour ne rien perdre tant que la table n'existe pas
  console.log('[GamePlay]', JSON.stringify(play));
  return 'memory';
}

/**
 * Dernière partie jouée depuis la même connexion ET le même navigateur depuis `sinceMs`.
 * (IP seule = trop de faux positifs : les opérateurs mobiles partagent une IP entre
 * de nombreux abonnés. IP + user-agent bloque surtout ceux qui vident leurs cookies.)
 */
export async function findRecentPlay(
  ip: string,
  userAgent: string | null,
  sinceMs: number
): Promise<GamePlay | null> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const db = client();
  if (db) {
    try {
      let q = db
        .from('game_plays')
        .select('*')
        .eq('ip', ip)
        .gte('played_at', since)
        .order('played_at', { ascending: false })
        .limit(1);
      q = userAgent ? q.eq('user_agent', userAgent) : q.is('user_agent', null);
      const { data, error } = await q;
      if (!error) return (data?.[0] as GamePlay) ?? null;
    } catch (err) {
      console.error('[GamePlays] Lookup exception:', err);
    }
  }
  return (
    memoryPlays.find(
      (p) => p.ip === ip && p.user_agent === userAgent && p.played_at >= since
    ) ?? null
  );
}

/** Partie déjà jouée avec cette adresse e-mail (clé normalisée) depuis `sinceMs` */
export async function findPlayByEmail(key: string, sinceMs: number): Promise<GamePlay | null> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const db = client();
  if (db) {
    try {
      const { data, error } = await db
        .from('game_plays')
        .select('*')
        .eq('email_key', key)
        .gte('played_at', since)
        .order('played_at', { ascending: false })
        .limit(1);
      if (!error) return (data?.[0] as GamePlay) ?? null;
      console.error('[GamePlays] Email lookup error:', error.message);
    } catch (err) {
      console.error('[GamePlays] Email lookup exception:', err);
    }
  }
  return memoryPlays.find((p) => p.email_key === key && p.played_at >= since) ?? null;
}

/** Relie une partie à la commande passée ensuite depuis le même navigateur (cookie du jeu). */
export async function linkPlayToOrder(code: string, orderCode: string): Promise<void> {
  const now = new Date().toISOString();
  const db = client();
  if (db) {
    try {
      const { error } = await db
        .from('game_plays')
        .update({ order_code: orderCode, order_linked_at: now })
        .eq('code', code);
      if (!error) return;
    } catch (err) {
      console.error('[GamePlays] Link exception:', err);
    }
  }
  const p = memoryPlays.find((m) => m.code === code);
  if (p) {
    p.order_code = orderCode;
    p.order_linked_at = now;
  }
}

/** Toutes les parties, les plus récentes d'abord */
export async function listPlays(): Promise<{ plays: GamePlay[]; storage: PlayStorage; error?: string }> {
  const db = client();
  if (db) {
    try {
      const { data, error } = await db
        .from('game_plays')
        .select('*')
        .order('played_at', { ascending: false })
        .limit(5000);
      if (!error) {
        // Ajoute les éventuelles parties gardées en mémoire avant la création de la table
        const known = new Set((data || []).map((p) => p.code));
        const extra = memoryPlays.filter((p) => !known.has(p.code));
        return { plays: [...extra, ...((data || []) as GamePlay[])], storage: 'supabase' };
      }
      return { plays: [...memoryPlays], storage: 'memory', error: error.message };
    } catch (err) {
      return { plays: [...memoryPlays], storage: 'memory', error: String(err) };
    }
  }
  return { plays: [...memoryPlays], storage: 'memory' };
}

export type OrderLite = Pick<
  Order,
  | 'public_code'
  | 'client_name'
  | 'client_phone'
  | 'address'
  | 'postal_code'
  | 'city'
  | 'address_extra'
  | 'notes'
  | 'total_cents'
  | 'status'
  | 'created_at'
>;

export interface GamePlayRow extends GamePlay {
  /** 'play' = partie enregistrée ; 'order' = bon retrouvé seulement dans une commande */
  source: 'play' | 'order';
  usedOrder: Omit<OrderLite, 'notes'> | null;
  linkedOrder: Omit<OrderLite, 'notes'> | null;
  sameIpCount: number;
  sameEmailCount: number;
  sameCustomerCount: number;
}
