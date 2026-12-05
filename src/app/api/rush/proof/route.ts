import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { insertProof, updatePlayer } from '@/lib/rush/store';
import { RUSH, currentPlayer, publicState } from '@/lib/rush/server';

const MAX_LEN = 600_000; // ~450 Ko d'image (déjà compressée dans le navigateur)

/** Envoi de la preuve Snap (capture de la story) pour débloquer la vie bonus */
export async function POST(req: NextRequest) {
  try {
    const p = await currentPlayer(req);
    if (!p) return NextResponse.json({ error: 'Inscrivez-vous d’abord.' }, { status: 401 });
    if (p.proof_status === 'approved') return NextResponse.json({ error: 'Votre vie bonus est déjà débloquée.' }, { status: 409 });
    if (p.proof_status === 'pending') return NextResponse.json({ error: 'Votre preuve est en cours de vérification.' }, { status: 409 });
    const body = (await req.json().catch(() => ({}))) as { image?: unknown };
    const image = typeof body.image === 'string' ? body.image : '';
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > MAX_LEN) {
      return NextResponse.json({ error: 'Image invalide ou trop lourde.' }, { status: 400 });
    }
    await insertProof({
      id: randomUUID(),
      player_id: p.id,
      season: RUSH.season,
      image,
      status: 'pending',
      reason: null,
      created_at: new Date().toISOString(),
    });
    await updatePlayer(p.id, { proof_status: 'pending' });
    return NextResponse.json(await publicState({ ...p, proof_status: 'pending' }));
  } catch (err) {
    console.error('[POST /api/rush/proof]', err);
    return NextResponse.json({ error: "La preuve n'a pas pu être envoyée." }, { status: 503 });
  }
}
