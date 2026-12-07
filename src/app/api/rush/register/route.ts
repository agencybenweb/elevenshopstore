import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { checkGameEmail } from '@/lib/game-email';
import { requestFingerprint } from '@/lib/game-plays';
import { findPlayerBy, insertPlayer } from '@/lib/rush/store';
import { RUSH, checkPseudo, hashToken, newToken, publicState, seasonWindow, setPlayerCookie } from '@/lib/rush/server';

/** Inscription : pseudo + e-mail (une inscription par adresse et par saison) */
export async function POST(req: NextRequest) {
  try {
    if (seasonWindow().status === 'ended') {
      return NextResponse.json({ error: 'Le concours est terminé.' }, { status: 403 });
    }
    const body = (await req.json().catch(() => ({}))) as { pseudo?: unknown; email?: unknown };
    const pseudo = checkPseudo(body.pseudo);
    if (!pseudo.ok) return NextResponse.json({ error: pseudo.error, field: 'pseudo' }, { status: 400 });
    const email = await checkGameEmail(body.email);
    if (!email.ok) return NextResponse.json({ error: email.error, field: 'email' }, { status: 400 });

    const [byEmail, byPseudo] = await Promise.all([
      findPlayerBy(RUSH.season, 'email_key', email.key),
      findPlayerBy(RUSH.season, 'pseudo_key', pseudo.key),
    ]);
    if (byEmail) {
      return NextResponse.json(
        { error: 'Cette adresse est déjà inscrite : utilisez « Récupérer ma partie ».', field: 'email', recover: true },
        { status: 409 }
      );
    }
    if (byPseudo) {
      return NextResponse.json({ error: 'Ce pseudo est déjà pris.', field: 'pseudo' }, { status: 409 });
    }

    const fp = requestFingerprint(req.headers);
    const token = newToken();
    const player = await insertPlayer({
      id: randomUUID(),
      season: RUSH.season,
      pseudo: pseudo.pseudo,
      pseudo_key: pseudo.key,
      email: email.email,
      email_key: email.key,
      token_hash: hashToken(token),
      bonus_lives: 0,
      proof_status: 'none',
      best_score: 0,
      best_at: null,
      runs_count: 0,
      practice_best: 0,
      practice_at: null,
      banned: false,
      ip: fp.ip,
      user_agent: fp.user_agent,
      created_at: new Date().toISOString(),
    });
    const res = NextResponse.json(await publicState(player));
    setPlayerCookie(res, player.id, token);
    return res;
  } catch (err) {
    console.error('[POST /api/rush/register]', err);
    return NextResponse.json({ error: 'Inscription impossible pour le moment.' }, { status: 503 });
  }
}
