import { NextRequest, NextResponse } from 'next/server';
import { MAX_FRAMES, simulate } from '@/lib/rush/engine';
import { getRun, updatePlayer, updateRun } from '@/lib/rush/store';
import { PRACTICE_DAY, currentPlayer, invalidateLeaderboard, publicState } from '@/lib/rush/server';

/**
 * Fin de partie : le serveur rejoue la partie (même graine + mêmes taps) et ne garde
 * que le score qu'il recalcule lui-même. Un score envoyé qui ne correspond pas est refusé.
 */
export async function POST(req: NextRequest) {
  try {
    const p = await currentPlayer(req);
    if (!p) return NextResponse.json({ error: 'Session expirée.' }, { status: 401 });
    const body = (await req.json().catch(() => ({}))) as { runId?: unknown; taps?: unknown; score?: unknown };
    const run = typeof body.runId === 'string' ? await getRun(body.runId) : null;
    if (!run || run.player_id !== p.id) return NextResponse.json({ error: 'Partie inconnue.' }, { status: 404 });
    if (run.ended_at) return NextResponse.json({ error: 'Partie déjà terminée.' }, { status: 409 });

    const taps = Array.isArray(body.taps) ? body.taps : [];
    const valid =
      taps.length <= MAX_FRAMES &&
      taps.every((t, i) => Number.isInteger(t) && t >= 0 && t <= MAX_FRAMES && (i === 0 || t > (taps[i - 1] as number)));
    const result = valid ? simulate(run.seed, taps as number[]) : { score: 0, frames: 0, fruits: 0, ok: false };

    // la partie ne peut pas être plus rapide que le temps réel (60 images/s, petite marge)
    const elapsed = (Date.now() - new Date(run.started_at).getTime()) / 1000;
    const fastEnough = elapsed + 2 >= result.frames / 60;
    const ok = valid && result.ok && fastEnough && result.score === Number(body.score);
    const score = ok ? result.score : 0;

    await updateRun(run.id, { ended_at: new Date().toISOString(), score, frames: result.frames, valid: ok });
    let improved = false;
    const now = new Date().toISOString();
    const practice = run.day === PRACTICE_DAY;
    const patch: Partial<typeof p> = practice ? {} : { runs_count: (p.runs_count || 0) + 1 };
    if (practice) {
      if (ok && score > (p.practice_best || 0)) {
        patch.practice_best = score;
        patch.practice_at = now;
        improved = true;
      }
    } else if (ok && score > p.best_score) {
      patch.best_score = score;
      patch.best_at = now;
      improved = true;
    }
    if (Object.keys(patch).length) await updatePlayer(p.id, patch);
    if (improved) invalidateLeaderboard(practice ? 'practice' : 'contest');
    if (!ok) console.warn('[Rush] Score refusé', { player: p.pseudo, claimed: body.score, computed: result.score, elapsed });

    return NextResponse.json({
      ok,
      score,
      improved,
      practice,
      state: await publicState({ ...p, ...patch }),
    });
  } catch (err) {
    console.error('[POST /api/rush/finish]', err);
    return NextResponse.json({ error: "Le score n'a pas pu être enregistré." }, { status: 503 });
  }
}
