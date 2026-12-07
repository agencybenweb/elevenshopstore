import { NextRequest, NextResponse } from 'next/server';
import { randomInt, randomUUID } from 'crypto';
import { insertRun } from '@/lib/rush/store';
import { PRACTICE_DAY, RUSH, currentPlayer, livesLeft, parisDay, seasonWindow } from '@/lib/rush/server';

/**
 * Démarre une partie et fournit la graine du parcours.
 * - classée (par défaut) : concours ouvert, consomme une vie ;
 * - entraînement ({ mode: 'practice' }) : illimitée, compte pour le classement d'entraînement.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { mode?: unknown };
    const practice = body.mode === 'practice';
    if (!practice && seasonWindow().status !== 'open') {
      return NextResponse.json({ error: "Le concours n'est pas ouvert." }, { status: 403 });
    }
    if (practice && seasonWindow().status === 'ended') {
      return NextResponse.json({ error: 'Le concours est terminé.' }, { status: 403 });
    }
    const p = await currentPlayer(req);
    if (!p) return NextResponse.json({ error: 'Inscrivez-vous pour jouer.' }, { status: 401 });
    if (p.banned) return NextResponse.json({ error: 'Votre compte est exclu du concours.' }, { status: 403 });
    if (!practice && (await livesLeft(p)) <= 0) {
      return NextResponse.json({ error: "Plus de vie aujourd'hui : revenez demain !" }, { status: 429 });
    }
    const run = await insertRun({
      id: randomUUID(),
      player_id: p.id,
      season: RUSH.season,
      seed: randomInt(1, 2 ** 31 - 1),
      day: practice ? PRACTICE_DAY : parisDay(),
      started_at: new Date().toISOString(),
      ended_at: null,
      score: null,
      frames: null,
      valid: null,
    });
    return NextResponse.json({ runId: run.id, seed: run.seed });
  } catch (err) {
    console.error('[POST /api/rush/start]', err);
    return NextResponse.json({ error: 'Impossible de lancer la partie.' }, { status: 503 });
  }
}
