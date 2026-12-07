/**
 * Eleven Rush — règles du concours côté serveur (saison, vies, joueur connecté).
 */
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { countRunsOnDay, getPlayer, leaderboard, rankOf, type Board, type RushPlayer } from './store';

export const RUSH = siteConfig.rush;
export const RUSH_COOKIE = `eleven_rush_${RUSH.season}`;

export function seasonWindow(now = Date.now()) {
  const start = new Date(RUSH.startsAt).getTime();
  const end = new Date(RUSH.endsAt).getTime();
  return {
    season: RUSH.season,
    startsAt: RUSH.startsAt,
    endsAt: RUSH.endsAt,
    status: now < start ? ('upcoming' as const) : now >= end ? ('ended' as const) : ('open' as const),
  };
}

/** Valeur de « day » des parties d'entraînement (ne consomment aucune vie) */
export const PRACTICE_DAY = 'practice';

/** Jour en cours à Paris (les vies se rechargent à minuit, heure de Paris) */
export function parisDay(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(date);
}

export function livesPerDay(p: RushPlayer): number {
  return RUSH.livesPerDay + (p.proof_status === 'approved' ? RUSH.bonusLivesPerDay : 0) + (p.bonus_lives || 0);
}

export async function livesLeft(p: RushPlayer): Promise<number> {
  const used = await countRunsOnDay(p.id, parisDay());
  return Math.max(0, livesPerDay(p) - used);
}

/* ── Session joueur : cookie httpOnly "id.secret" (seul le hash du secret est stocké) ── */
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

export function newToken() {
  return randomBytes(24).toString('base64url');
}

export function setPlayerCookie(res: NextResponse, playerId: string, token: string) {
  res.cookies.set(RUSH_COOKIE, `${playerId}.${token}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 24 * 3600,
    path: '/',
  });
}

export async function currentPlayer(req: NextRequest): Promise<RushPlayer | null> {
  const raw = req.cookies.get(RUSH_COOKIE)?.value;
  if (!raw) return null;
  const dot = raw.indexOf('.');
  if (dot < 0) return null;
  const id = raw.slice(0, dot);
  const token = raw.slice(dot + 1);
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const p = await getPlayer(id);
  if (!p || p.season !== RUSH.season) return null;
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(p.token_hash);
  return a.length === b.length && timingSafeEqual(a, b) ? p : null;
}

/* ── Pseudo ── */
// mots interdits n'importe où dans le pseudo
const BAD_WORDS = [
  'pute', 'salope', 'connard', 'connasse', 'encule', 'batard', 'niquer', 'niktamer', 'tamere', 'tagueule',
  'tapette', 'negro', 'negre', 'bougnoul', 'youpin', 'hitler', 'couille', 'chatte', 'merde', 'abruti',
  'debile', 'gouine', 'porn', 'zizi', 'teub', 'raciste', 'nazi',
];
// mots courts interdits seulement s'ils forment tout le pseudo (évite de bloquer « unique », « biter »…)
const BAD_EXACT = ['pd', 'fdp', 'ntm', 'cul', 'bite', 'nique', 'pede', 'sexe', 'tg', 'ftg'];

export function pseudoKey(pseudo: string): string {
  return pseudo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function checkPseudo(input: unknown): { ok: true; pseudo: string; key: string } | { ok: false; error: string } {
  const pseudo = String(input ?? '').trim().replace(/\s+/g, ' ');
  if (pseudo.length < 3 || pseudo.length > 16) {
    return { ok: false, error: 'Le pseudo doit faire entre 3 et 16 caractères.' };
  }
  if (!/^[\p{L}\p{N} _.\-]+$/u.test(pseudo)) {
    return { ok: false, error: 'Pseudo : lettres, chiffres, espaces, « . », « - » et « _ » uniquement.' };
  }
  const key = pseudoKey(pseudo);
  const leet = key.replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  if (key.length < 3 || BAD_EXACT.includes(leet) || BAD_WORDS.some((w) => leet.includes(w))) {
    return { ok: false, error: 'Ce pseudo n’est pas autorisé.' };
  }
  return { ok: true, pseudo, key };
}

/* ── État renvoyé au navigateur ── */
type BoardRows = Awaited<ReturnType<typeof leaderboard>>;
const boardCache: Partial<Record<Board, { at: number; rows: BoardRows }>> = {};

export async function cachedLeaderboard(board: Board = 'contest') {
  const hit = boardCache[board];
  if (hit && Date.now() - hit.at < 10_000) return hit.rows;
  const rows = await leaderboard(RUSH.season, 10, board);
  boardCache[board] = { at: Date.now(), rows };
  return rows;
}
export function invalidateLeaderboard(board: Board = 'contest') {
  delete boardCache[board];
}

export async function publicState(p: RushPlayer | null) {
  const [board, practiceBoard, me] = await Promise.all([
    cachedLeaderboard('contest'),
    cachedLeaderboard('practice'),
    p
      ? (async () => {
          const [lives, rank, practiceRank] = await Promise.all([
            livesLeft(p),
            p.best_score > 0 && p.best_at ? rankOf(RUSH.season, p.best_score, p.best_at) : Promise.resolve(null),
            p.practice_best > 0 && p.practice_at
              ? rankOf(RUSH.season, p.practice_best, p.practice_at, 'practice')
              : Promise.resolve(null),
          ]);
          return {
            pseudo: p.pseudo,
            best: p.best_score,
            rank,
            practiceBest: p.practice_best || 0,
            practiceRank,
            livesLeft: p.banned ? 0 : lives,
            livesPerDay: livesPerDay(p),
            proofStatus: p.proof_status,
            banned: p.banned,
          };
        })()
      : Promise.resolve(null),
  ]);
  return {
    window: seasonWindow(),
    name: RUSH.name,
    prizes: RUSH.prizes,
    livesPerDayBase: RUSH.livesPerDay,
    leaderboard: board.map((r, i) => ({ rank: i + 1, pseudo: r.pseudo, score: r.score })),
    practiceLeaderboard: practiceBoard.map((r, i) => ({ rank: i + 1, pseudo: r.pseudo, score: r.score })),
    me,
  };
}
