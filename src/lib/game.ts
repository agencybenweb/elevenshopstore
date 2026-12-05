/**
 * ══════════════════════════════════════════════
 *  ELEVEN SHOP — Jeu "Ticket à gratter" : bons de réduction signés (serveur)
 * ══════════════════════════════════════════════
 *
 * Un bon est un code court (ex. JEU-7K2P-QX9M-4TBA) qui contient, signé par HMAC :
 *  - le type (gagnant -3 € / consolation -1,50 €)
 *  - l'heure d'expiration
 *  - un aléa (unicité)
 * Impossible d'en fabriquer un faux sans le secret serveur. L'usage unique est vérifié
 * en cherchant le code dans les commandes déjà passées (tag [PROMO:...] dans les notes).
 */
import { createHmac, randomInt } from 'crypto';
import { siteConfig } from '@/config/site';
import { getServiceRoleClient, isSupabaseConfigured } from '@/lib/supabase';
import { inMemoryOrders } from '@/lib/orders-store';

const { winChance, winCents, consolationCents, validityHours } = siteConfig.game;

// Origine du temps encodé dans le code, par tranches de 10 min (20 bits ≈ 19 ans)
const EPOCH_MS = Date.UTC(2026, 0, 1);
const UNIT_MS = 10 * 60_000;
// Alphabet sans caractères ambigus (pas de 0/O, 1/I/L, U)
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const BASE = BigInt(ALPHABET.length);
const CODE_CHARS = 13;

export type VoucherKind = 'win' | 'consolation';

export interface Voucher {
  code: string;
  kind: VoucherKind;
  amountCents: number;
  expiresAt: string; // ISO
}

function getSecret(): string {
  return (
    process.env.GAME_VOUCHER_SECRET ||
    process.env.ORDER_CANCEL_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.TELEGRAM_BOT_TOKEN ||
    'eleven-shop-dev-secret'
  );
}

// Chaque session du jeu signe avec son propre espace de noms : les bons d'une session
// précédente ne passent plus la vérification (session 1 = "game:", ensuite "game<n>:").
const CURRENT_ROUND: number = siteConfig.game.round;
const ns = (round: number) => (round <= 1 ? 'game:' : `game${round}:`);

function mac24(payload: bigint, round = CURRENT_ROUND): bigint {
  const digest = createHmac('sha256', getSecret()).update(`${ns(round)}${payload.toString(16)}`).digest();
  return BigInt(digest.readUIntBE(0, 3)); // 24 bits
}

function encode(n: bigint): string {
  let s = '';
  for (let i = 0; i < CODE_CHARS; i++) {
    s = ALPHABET[Number(n % BASE)] + s;
    n /= BASE;
  }
  return s;
}

function decode(s: string): bigint | null {
  let n = BigInt(0);
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    n = n * BASE + BigInt(v);
  }
  return n;
}

function format(raw: string): string {
  return `JEU-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

/** Normalise une saisie client : "jeu 7k2p-qx9m..." → "JEU-7K2P-QX9M-..." */
export function normalizeVoucherCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^JEU/, '');
  return raw.length === CODE_CHARS ? format(raw) : input.trim().toUpperCase();
}

function amountFor(kind: VoucherKind): number {
  return kind === 'win' ? winCents : consolationCents;
}

export function createVoucher(kind: VoucherKind, now = Date.now()): Voucher {
  const expUnits = BigInt(Math.ceil((now - EPOCH_MS) / UNIT_MS) + validityHours * 6);
  const nonce = BigInt(randomInt(0, 1 << 15));
  const payload = (BigInt(kind === 'win' ? 1 : 0) << BigInt(35)) | (expUnits << BigInt(15)) | nonce;
  const full = (payload << BigInt(24)) | mac24(payload);
  return {
    code: format(encode(full)),
    kind,
    amountCents: amountFor(kind),
    expiresAt: new Date(EPOCH_MS + Number(expUnits) * UNIT_MS).toISOString(),
  };
}

/** Décode et vérifie la signature d'un code. Ne vérifie ni l'expiration ni l'usage. */
export function parseVoucher(input: string, round = CURRENT_ROUND): Voucher | null {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^JEU/, '');
  if (raw.length !== CODE_CHARS) return null;
  const full = decode(raw);
  if (full === null) return null;
  const payload = full >> BigInt(24);
  const sig = full & BigInt(0xffffff);
  if (payload >> BigInt(36) !== BigInt(0)) return null;
  if (mac24(payload, round) !== sig) return null;

  const kind: VoucherKind = (payload >> BigInt(35)) & BigInt(1) ? 'win' : 'consolation';
  const expUnits = Number((payload >> BigInt(15)) & BigInt(0xfffff));
  return {
    code: format(raw),
    kind,
    amountCents: amountFor(kind),
    expiresAt: new Date(EPOCH_MS + expUnits * UNIT_MS).toISOString(),
  };
}

/** Le jeu n'est ouvert que pendant l'opération (startsAt → endsAt) */
export function gameWindow(now = Date.now()) {
  const start = new Date(siteConfig.game.startsAt).getTime();
  const end = new Date(siteConfig.game.endsAt).getTime();
  return {
    startsAt: siteConfig.game.startsAt,
    endsAt: siteConfig.game.endsAt,
    status: now < start ? ('upcoming' as const) : now >= end ? ('ended' as const) : ('open' as const),
  };
}

/** Tirage au sort côté serveur (le navigateur ne peut pas choisir le résultat) */
export function drawVoucher(): Voucher {
  const win = randomInt(0, 1_000_000) < winChance * 1_000_000;
  return createVoucher(win ? 'win' : 'consolation');
}

export const promoTag = (code: string, amountCents: number) => `[PROMO:${code}:${amountCents}]`;

async function isVoucherUsed(code: string): Promise<boolean> {
  const tag = `[PROMO:${code}:`;
  if (isSupabaseConfigured) {
    const client = getServiceRoleClient();
    if (client) {
      const { data, error } = await client
        .from('orders')
        .select('id, status')
        .ilike('notes', `%${tag}%`)
        .neq('status', 'cancelled')
        .limit(1);
      if (!error) return (data || []).length > 0;
      console.error('[Game] Voucher usage lookup error:', error);
    }
  }
  return inMemoryOrders.some((o) => o.status !== 'cancelled' && (o.notes || '').includes(tag));
}

export type VoucherCheck =
  | { ok: true; voucher: Voucher }
  | { ok: false; error: string };

/** Vérification complète avant d'appliquer un bon à une commande */
export async function validateVoucher(input: string): Promise<VoucherCheck> {
  const voucher = parseVoucher(input);
  if (!voucher) {
    for (let r = CURRENT_ROUND - 1; r >= 1; r--) {
      if (parseVoucher(input, r)) {
        return { ok: false, error: "Ce bon vient d'une ancienne session du jeu et n'est plus valable." };
      }
    }
    return { ok: false, error: 'Code promo invalide.' };
  }
  if (Date.now() > new Date(voucher.expiresAt).getTime()) {
    return { ok: false, error: `Ce bon a expiré (valable ${validityHours} h).` };
  }
  if (await isVoucherUsed(voucher.code)) {
    return { ok: false, error: 'Ce bon a déjà été utilisé.' };
  }
  return { ok: true, voucher };
}
