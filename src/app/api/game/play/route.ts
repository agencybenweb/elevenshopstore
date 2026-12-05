import { NextRequest, NextResponse } from 'next/server';
import { drawVoucher, parseVoucher, gameWindow } from '@/lib/game';
import { siteConfig } from '@/config/site';
import { findRecentPlay, recordPlay, requestFingerprint } from '@/lib/game-plays';

/**
 * Jeu "Ticket à gratter" — une partie par semaine.
 * La partie est mémorisée dans un cookie httpOnly (code + date), complétée par une
 * limite par connexion + navigateur (IP + user-agent, table game_plays) pour freiner
 * ceux qui vident leurs cookies. Chaque partie est enregistrée pour le panel admin.
 */
const COOKIE = 'eleven_game';
const COOLDOWN_MS = siteConfig.game.cooldownDays * 24 * 3_600_000;

function readPlayed(req: NextRequest) {
  const raw = req.cookies.get(COOKIE)?.value;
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

/** État : a-t-il déjà joué cette semaine ? (renvoie son ticket le cas échéant) */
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
        error: 'Vous avez déjà joué cette semaine.',
        voucher: played.voucher,
        nextPlayAt: nextPlayAt(played.playedAt),
      },
      { status: 429 }
    );
  }

  const fp = requestFingerprint(req.headers);
  const recent = await findRecentPlay(fp.ip, fp.user_agent, COOLDOWN_MS);
  if (recent) {
    const lastAt = new Date(recent.played_at).getTime();
    return NextResponse.json(
      {
        error: 'Une partie a déjà été jouée depuis cet appareil cette semaine.',
        nextPlayAt: nextPlayAt(lastAt),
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
    ...fp,
  });

  const res = NextResponse.json({ canPlay: false, voucher, nextPlayAt: nextPlayAt(now) });
  res.cookies.set(COOKIE, `${voucher.code}|${now}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: siteConfig.game.cooldownDays * 24 * 3600,
    path: '/',
  });
  return res;
}
