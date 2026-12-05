import { NextRequest, NextResponse } from 'next/server';
import { currentPlayer, publicState } from '@/lib/rush/server';

export const dynamic = 'force-dynamic';

/** État du concours : saison, classement, joueur connecté */
export async function GET(req: NextRequest) {
  try {
    const p = await currentPlayer(req);
    return NextResponse.json(await publicState(p));
  } catch (err) {
    console.error('[GET /api/rush]', err);
    return NextResponse.json({ error: 'Le concours est momentanément indisponible.' }, { status: 503 });
  }
}
