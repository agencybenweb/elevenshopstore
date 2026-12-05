import { NextRequest, NextResponse } from 'next/server';
import { randomInt, randomUUID } from 'crypto';
import { insertRun } from '@/lib/rush/store';
import { RUSH, currentPlayer, livesLeft, parisDay, seasonWindow } from '@/lib/rush/server';

/** Démarre une partie classée : consomme une vie et fournit la graine du parcours */
export async function POST(req: NextRequest) {
  try {
    if (seasonWindow().status !== 'open') {
      return NextResponse.json({ error: "Le concours n'est pas ouvert." }, { status: 403 });
    }
    const p = await currentPlayer(req);
    if (!p) return NextResponse.json({ error: 'Inscrivez-vous pour jouer.' }, { status: 401 });
    if (p.banned) return NextResponse.json({ error: 'Votre compte est exclu du concours.' }, { status: 403 });
    if ((await livesLeft(p)) <= 0) {
      return NextResponse.json({ error: "Plus de vie aujourd'hui : revenez demain !" }, { status: 429 });
    }
    const run = await insertRun({
      id: randomUUID(),
      player_id: p.id,
      season: RUSH.season,
      seed: randomInt(1, 2 ** 31 - 1),
      day: parisDay(),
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
