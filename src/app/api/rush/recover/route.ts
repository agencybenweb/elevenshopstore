import { NextRequest, NextResponse } from 'next/server';
import { emailKey } from '@/lib/game-email';
import { findPlayerBy, updatePlayer } from '@/lib/rush/store';
import { RUSH, hashToken, newToken, pseudoKey, publicState, setPlayerCookie } from '@/lib/rush/server';

/**
 * Récupérer sa partie sur un autre appareil : e-mail + pseudo.
 * (À remplacer par un code envoyé par e-mail quand un service d'envoi sera en place.)
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { pseudo?: unknown; email?: unknown };
    const email = String(body.email ?? '').trim().toLowerCase();
    const pseudo = String(body.pseudo ?? '');
    if (!email || !pseudo) {
      return NextResponse.json({ error: 'Entrez votre e-mail et votre pseudo.' }, { status: 400 });
    }
    const p = await findPlayerBy(RUSH.season, 'email_key', emailKey(email));
    if (!p || p.pseudo_key !== pseudoKey(pseudo)) {
      return NextResponse.json({ error: 'Aucun joueur avec cet e-mail et ce pseudo.' }, { status: 404 });
    }
    // nouveau jeton : l'ancien appareil est déconnecté
    const token = newToken();
    await updatePlayer(p.id, { token_hash: hashToken(token) });
    const res = NextResponse.json(await publicState({ ...p, token_hash: hashToken(token) }));
    setPlayerCookie(res, p.id, token);
    return res;
  } catch (err) {
    console.error('[POST /api/rush/recover]', err);
    return NextResponse.json({ error: 'Récupération impossible pour le moment.' }, { status: 503 });
  }
}
