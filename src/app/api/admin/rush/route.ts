import { NextRequest, NextResponse } from 'next/server';
import { validateAdminRequest } from '@/lib/admin-auth';
import { countRunsOnDay, getPlayer, getProof, listPlayers, listProofs, updatePlayer, updateProof } from '@/lib/rush/store';
import { RUSH, invalidateLeaderboard, livesPerDay, parisDay, seasonWindow } from '@/lib/rush/server';
import { isSupabaseConfigured } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const deny = () => NextResponse.json({ error: 'Accès non autorisé' }, { status: 401 });

/** Concours Eleven Rush : joueurs, classement, preuves Snap */
export async function GET(req: NextRequest) {
  if (!validateAdminRequest(req)) return deny();
  try {
    // capture d'une preuve, chargée à part (les images sont lourdes)
    const proofId = req.nextUrl.searchParams.get('proof');
    if (proofId) {
      const proof = await getProof(proofId);
      return proof
        ? NextResponse.json({ image: proof.image })
        : NextResponse.json({ error: 'Preuve introuvable' }, { status: 404 });
    }
    const [players, proofs] = await Promise.all([listPlayers(RUSH.season), listProofs(RUSH.season)]);
    const today = parisDay();
    const ipCounts = new Map<string, number>();
    for (const p of players) if (p.ip) ipCounts.set(p.ip, (ipCounts.get(p.ip) || 0) + 1);
    const pseudoOf = new Map(players.map((p) => [p.id, p.pseudo]));
    let rank = 0;
    const rows = await Promise.all(
      players.map(async (p) => {
        const ranked = !p.banned && p.best_score > 0;
        if (ranked) rank++;
        return {
          id: p.id,
          pseudo: p.pseudo,
          email: p.email,
          rank: ranked ? rank : null,
          best_score: p.best_score,
          best_at: p.best_at,
          practice_best: p.practice_best || 0,
          runs_count: p.runs_count,
          runs_today: await countRunsOnDay(p.id, today),
          lives_per_day: livesPerDay(p),
          bonus_lives: p.bonus_lives,
          proof_status: p.proof_status,
          banned: p.banned,
          ip: p.ip,
          user_agent: p.user_agent,
          same_ip: p.ip ? ipCounts.get(p.ip) || 0 : 0,
          created_at: p.created_at,
        };
      })
    );
    return NextResponse.json({
      season: { ...seasonWindow(), name: RUSH.name, prizes: RUSH.prizes, livesPerDay: RUSH.livesPerDay },
      storage: isSupabaseConfigured ? 'supabase' : 'memory',
      players: rows,
      proofs: proofs.map(({ image: _image, ...pr }) => ({ ...pr, pseudo: pseudoOf.get(pr.player_id) || '?' })), // eslint-disable-line @typescript-eslint/no-unused-vars
    });
  } catch (err) {
    console.error('[GET /api/admin/rush]', err);
    return NextResponse.json({ error: 'Erreur de lecture du concours (tables rush_* créées ?)' }, { status: 500 });
  }
}

type Action =
  | { action: 'approve'; proofId: string }
  | { action: 'reject'; proofId: string; reason?: string }
  | { action: 'ban' | 'unban'; playerId: string }
  | { action: 'bonus'; playerId: string; lives: number };

export async function POST(req: NextRequest) {
  if (!validateAdminRequest(req)) return deny();
  try {
    const body = (await req.json().catch(() => ({}))) as Action;
    if (body.action === 'approve' || body.action === 'reject') {
      const proof = await getProof(String(body.proofId));
      if (!proof) return NextResponse.json({ error: 'Preuve introuvable' }, { status: 404 });
      const status = body.action === 'approve' ? 'approved' : 'rejected';
      const reason = body.action === 'reject' ? String(body.reason || '').slice(0, 200) || null : null;
      await updateProof(proof.id, { status, reason });
      await updatePlayer(proof.player_id, { proof_status: status });
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'ban' || body.action === 'unban') {
      const p = await getPlayer(String(body.playerId));
      if (!p) return NextResponse.json({ error: 'Joueur introuvable' }, { status: 404 });
      await updatePlayer(p.id, { banned: body.action === 'ban' });
      invalidateLeaderboard();
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'bonus') {
      const p = await getPlayer(String(body.playerId));
      if (!p) return NextResponse.json({ error: 'Joueur introuvable' }, { status: 404 });
      const lives = Math.max(0, Math.min(5, Math.floor(Number(body.lives) || 0)));
      await updatePlayer(p.id, { bonus_lives: lives });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Action inconnue' }, { status: 400 });
  } catch (err) {
    console.error('[POST /api/admin/rush]', err);
    return NextResponse.json({ error: 'Action impossible' }, { status: 500 });
  }
}
