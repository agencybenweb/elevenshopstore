/**
 * Eleven Rush — accès aux données (Supabase, ou mémoire en local sans Supabase).
 * Tables : supabase/migration_rush.sql
 */
import { getServiceRoleClient, isSupabaseConfigured } from '@/lib/supabase';

export interface RushPlayer {
  id: string;
  season: string;
  pseudo: string;
  pseudo_key: string;
  email: string;
  email_key: string;
  token_hash: string;
  bonus_lives: number;
  proof_status: 'none' | 'pending' | 'approved' | 'rejected';
  best_score: number;
  best_at: string | null;
  runs_count: number;
  banned: boolean;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface RushRun {
  id: string;
  player_id: string;
  season: string;
  seed: number;
  day: string; // AAAA-MM-JJ (heure de Paris)
  started_at: string;
  ended_at: string | null;
  score: number | null;
  frames: number | null;
  valid: boolean | null;
}

export interface RushProof {
  id: string;
  player_id: string;
  season: string;
  image: string; // data URL JPEG compressée
  status: 'pending' | 'approved' | 'rejected';
  reason: string | null;
  created_at: string;
}

type Table = 'rush_players' | 'rush_runs' | 'rush_proofs';

declare global {
  // eslint-disable-next-line no-var
  var __ELEVEN_RUSH__: { rush_players: RushPlayer[]; rush_runs: RushRun[]; rush_proofs: RushProof[] } | undefined;
}
const mem = (global.__ELEVEN_RUSH__ ??= { rush_players: [], rush_runs: [], rush_proofs: [] });

function db() {
  return isSupabaseConfigured ? getServiceRoleClient() : null;
}

export class RushStoreError extends Error {}

function fail(op: string, message: string): never {
  console.error(`[Rush] ${op}:`, message);
  throw new RushStoreError(message);
}

async function insert<T extends { id: string }>(table: Table, row: T): Promise<T> {
  const c = db();
  if (c) {
    const { error } = await c.from(table).insert(row);
    if (error) fail(`insert ${table}`, error.message);
    return row;
  }
  (mem[table] as unknown as T[]).push(row);
  return row;
}

async function update<T>(table: Table, id: string, patch: Partial<T>): Promise<void> {
  const c = db();
  if (c) {
    const { error } = await c.from(table).update(patch as Record<string, unknown>).eq('id', id);
    if (error) fail(`update ${table}`, error.message);
    return;
  }
  const row = (mem[table] as unknown as (T & { id: string })[]).find((r) => r.id === id);
  if (row) Object.assign(row, patch);
}

async function findOne<T>(table: Table, filters: Record<string, string | number | boolean>): Promise<T | null> {
  const c = db();
  if (c) {
    let q = c.from(table).select('*');
    for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
    const { data, error } = await q.limit(1);
    if (error) fail(`select ${table}`, error.message);
    return (data?.[0] as T) ?? null;
  }
  return (
    ((mem[table] as unknown as Record<string, unknown>[]).find((r) =>
      Object.entries(filters).every(([k, v]) => r[k] === v)
    ) as T) ?? null
  );
}

/* ── Joueurs ── */
export const getPlayer = (id: string) => findOne<RushPlayer>('rush_players', { id });
export const findPlayerBy = (season: string, field: 'email_key' | 'pseudo_key', value: string) =>
  findOne<RushPlayer>('rush_players', { season, [field]: value });
export const insertPlayer = (p: RushPlayer) => insert('rush_players', p);
export const updatePlayer = (id: string, patch: Partial<RushPlayer>) => update<RushPlayer>('rush_players', id, patch);

export async function listPlayers(season: string): Promise<RushPlayer[]> {
  const c = db();
  if (c) {
    const { data, error } = await c
      .from('rush_players')
      .select('*')
      .eq('season', season)
      .order('best_score', { ascending: false })
      .order('best_at', { ascending: true })
      .limit(5000);
    if (error) fail('list players', error.message);
    return (data || []) as RushPlayer[];
  }
  return mem.rush_players
    .filter((p) => p.season === season)
    .sort((a, b) => b.best_score - a.best_score || (a.best_at || '').localeCompare(b.best_at || ''));
}

/** Classement : meilleurs scores (> 0), joueurs non exclus */
export async function leaderboard(season: string, limit: number) {
  const c = db();
  let rows: Pick<RushPlayer, 'id' | 'pseudo' | 'best_score' | 'best_at'>[];
  if (c) {
    const { data, error } = await c
      .from('rush_players')
      .select('id, pseudo, best_score, best_at')
      .eq('season', season)
      .eq('banned', false)
      .gt('best_score', 0)
      .order('best_score', { ascending: false })
      .order('best_at', { ascending: true })
      .limit(limit);
    if (error) fail('leaderboard', error.message);
    rows = data || [];
  } else {
    rows = (await listPlayers(season)).filter((p) => !p.banned && p.best_score > 0).slice(0, limit);
  }
  return rows;
}

/** Rang d'un score (1 = premier) */
export async function rankOf(season: string, score: number, at: string): Promise<number> {
  const c = db();
  if (c) {
    const [{ count: higher, error: e1 }, { count: tieBefore, error: e2 }] = await Promise.all([
      c.from('rush_players').select('id', { count: 'exact', head: true })
        .eq('season', season).eq('banned', false).gt('best_score', score),
      c.from('rush_players').select('id', { count: 'exact', head: true })
        .eq('season', season).eq('banned', false).eq('best_score', score).lt('best_at', at),
    ]);
    if (e1 || e2) fail('rank', (e1 || e2)!.message);
    return (higher || 0) + (tieBefore || 0) + 1;
  }
  return (
    mem.rush_players.filter(
      (p) =>
        p.season === season &&
        !p.banned &&
        (p.best_score > score || (p.best_score === score && (p.best_at || '') < at))
    ).length + 1
  );
}

/* ── Parties ── */
export const getRun = (id: string) => findOne<RushRun>('rush_runs', { id });
export const insertRun = (r: RushRun) => insert('rush_runs', r);
export const updateRun = (id: string, patch: Partial<RushRun>) => update<RushRun>('rush_runs', id, patch);

export async function countRunsOnDay(playerId: string, day: string): Promise<number> {
  const c = db();
  if (c) {
    const { count, error } = await c
      .from('rush_runs')
      .select('id', { count: 'exact', head: true })
      .eq('player_id', playerId)
      .eq('day', day);
    if (error) fail('count runs', error.message);
    return count || 0;
  }
  return mem.rush_runs.filter((r) => r.player_id === playerId && r.day === day).length;
}

/* ── Preuves Snap ── */
export const getProof = (id: string) => findOne<RushProof>('rush_proofs', { id });
export const insertProof = (p: RushProof) => insert('rush_proofs', p);
export const updateProof = (id: string, patch: Partial<RushProof>) => update<RushProof>('rush_proofs', id, patch);

export async function listProofs(season: string): Promise<RushProof[]> {
  const c = db();
  if (c) {
    const { data, error } = await c
      .from('rush_proofs')
      .select('*')
      .eq('season', season)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) fail('list proofs', error.message);
    return (data || []) as RushProof[];
  }
  return mem.rush_proofs.filter((p) => p.season === season).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
