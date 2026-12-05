import { NextRequest, NextResponse } from 'next/server';
import { drawVoucher, parseVoucher, gameWindow } from '@/lib/game';
import { siteConfig } from '@/config/site';
import { findPlayByEmail, findRecentPlay, recordPlay, requestFingerprint } from '@/lib/game-plays';
import { checkGameEmail } from '@/lib/game-email';
import { GAME_COOKIE } from '@/lib/game-keys';

/**
 * Jeu "Ticket à gratter" — une partie par personne pendant l'opération.
 * Limites : adresse e-mail obligatoire (une partie par adresse), cookie httpOnly
 * (code + date) et connexion + navigateur (IP + user-agent). Chaque partie est
 * enregistrée dans la table game_plays pour le panel admin.
 */
const COOLDOWN_MS = siteConfig.game.cooldownDays * 24 * 3_600_000;

function readPlayed(req: NextRequest) {
  const raw = req.cookies.get(GAME_COOKIE)?.value;
  if (!raw) return null;
  const [code, at] = raw.split('|');
  const playedAt = Number(at);
  const voucher = code ? parseVoucher(code) : null;
  if (!voucher || !Number.isFinite(playedAt) || Date.now() - playedAt > COOLDOWN_MS) return null;
  return { voucher, playedAt };
}

function nextPlayAt(playedAt: number) {
  return new Date(playedAt + COOLDOWN_MS).toISOString();
}

/** État : a-t-il déjà joué ? (renvoie son ticket le cas échéant) */
export async function GET(req: NextRequest) {
  const played = readPlayed(req);
  const window = gameWindow();
  if (played) {
    return NextResponse.json({
      window,
      canPlay: false,
      voucher: played.voucher,
      nextPlayAt: nextPlayAt(played.playedAt),
    });
  }
  return NextResponse.json({ window, canPlay: window.status === 'open' });
}

export async function POST(req: NextRequest) {
  const window = gameWindow();
  if (window.status !== 'open') {
    return NextResponse.json(
      {
        window,
        error:
          window.status === 'ended'
            ? 'Le jeu est terminé. Merci à tous les participants !'
            : "Le jeu n'a pas encore commencé.",
      },
      { status: 403 }
    );
  }
  const played = readPlayed(req);
  if (played) {
    return NextResponse.json(
      {
        error: 'Vous avez déjà joué.',
        voucher: played.voucher,
        nextPlayAt: nextPlayAt(played.playedAt),
      },
      { status: 429 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { email?: unknown };
  const email = await checkGameEmail(body.email);
  if (!email.ok) {
    return NextResponse.json({ error: email.error, field: 'email' }, { status: 400 });
  }

  const fp = requestFingerprint(req.headers);
  const [byEmail, byDevice] = await Promise.all([
    findPlayByEmail(email.key, COOLDOWN_MS),
    findRecentPlay(fp.ip, fp.user_agent, COOLDOWN_MS),
  ]);
  if (byEmail) {
    return NextResponse.json(
      { error: 'Cette adresse e-mail a déjà participé au jeu.', field: 'email' },
      { status: 429 }
    );
  }
  if (byDevice) {
    return NextResponse.json(
      {
        error: 'Une partie a déjà été jouée depuis cet appareil.',
        nextPlayAt: nextPlayAt(new Date(byDevice.played_at).getTime()),
      },
      { status: 429 }
    );
  }

  const voucher = drawVoucher();
  const now = Date.now();
  await recordPlay({
    code: voucher.code,
    kind: voucher.kind,
    amount_cents: voucher.amountCents,
    played_at: new Date(now).toISOString(),
    expires_at: voucher.expiresAt,
    email: email.email,
    email_key: email.key,
    ...fp,
  });

  const res = NextResponse.json({ canPlay: false, voucher, nextPlayAt: nextPlayAt(now) });
  res.cookies.set(GAME_COOKIE, `${voucher.code}|${now}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: siteConfig.game.cooldownDays * 24 * 3600,
    path: '/',
  });
  return res;
}
