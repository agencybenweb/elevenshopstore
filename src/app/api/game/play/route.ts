import { NextRequest, NextResponse } from 'next/server';
import { drawVoucher, parseVoucher, gameWindow } from '@/lib/game';
import { siteConfig } from '@/config/site';

/**
 * Jeu "Ticket à gratter" — une partie par semaine.
 * La partie est mémorisée dans un cookie httpOnly (code + date), complété par une
 * limite par adresse IP pour freiner ceux qui vident leurs cookies.
 */
const COOKIE = 'eleven_game';
const COOLDOWN_MS = siteConfig.game.cooldownDays * 24 * 3_600_000;

declare global {
  // eslint-disable-next-line no-var
  var __ELEVEN_GAME_IPS__: Map<string, number> | undefined;
}
const ipPlays: Map<string, number> = (global.__ELEVEN_GAME_IPS__ ??= new Map());

function clientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    '127.0.0.1'
  );
}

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

  const ip = clientIp(req);
  const lastIpPlay = ipPlays.get(ip);
  if (lastIpPlay && Date.now() - lastIpPlay < COOLDOWN_MS) {
    return NextResponse.json(
      {
        error: 'Une partie a déjà été jouée depuis cette connexion cette semaine.',
        nextPlayAt: nextPlayAt(lastIpPlay),
      },
      { status: 429 }
    );
  }

  const voucher = drawVoucher();
  const now = Date.now();
  ipPlays.set(ip, now);
  if (ipPlays.size > 5000) ipPlays.clear();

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
