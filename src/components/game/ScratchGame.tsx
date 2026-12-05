'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { siteConfig } from '@/config/site';
import { Check, Copy, Download, Loader2, ShoppingBag, Sparkles } from 'lucide-react';

type Voucher = { code: string; kind: 'win' | 'consolation'; amountCents: number; expiresAt: string };

const SNAP_URL = `https://www.snapchat.com/add/${siteConfig.social.snapchat}`;
const VOUCHER_KEY = 'eleven_game_voucher';

function euros(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',').replace(',00', '') + ' €';
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
}

function useCountdown(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [iso]);
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'expiré';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${h}h ${String(m).padStart(2, '0')}min ${String(s).padStart(2, '0')}s`;
}

/* ── Image du ticket (PNG) pour l'envoyer sur Snapchat ── */
function drawTicketImage(v: Voucher): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  const win = v.kind === 'win';

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0A0A0A');
  bg.addColorStop(1, win ? '#3a0a22' : '#1e1e1e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // ticket
  const x = 90, y = 150, w = W - 180, h = H - 300, r = 48;
  ctx.save();
  ctx.shadowColor = 'rgba(255,42,133,0.55)';
  ctx.shadowBlur = 60;
  ctx.fillStyle = '#141414';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#FF2A85';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();

  // perforation
  ctx.setLineDash([18, 16]);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 40, y + h - 300);
  ctx.lineTo(x + w - 40, y + h - 300);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FF2A85';
  ctx.font = 'bold 64px "Bebas Neue", Impact, sans-serif';
  ctx.fillText('ELEVEN SHOP', W / 2, y + 120);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '600 34px Inter, Arial, sans-serif';
  ctx.fillText('TICKET À GRATTER', W / 2, y + 180);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = 'bold 72px Inter, Arial, sans-serif';
  ctx.fillText(win ? 'GAGNÉ ! 🎉' : 'BON CADEAU 🎁', W / 2, y + 330);

  ctx.fillStyle = win ? '#FF2A85' : '#FBBF24';
  ctx.font = 'bold 230px "Bebas Neue", Impact, sans-serif';
  ctx.fillText(`−${euros(v.amountCents)}`, W / 2, y + 560);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '500 36px Inter, Arial, sans-serif';
  ctx.fillText('sur votre commande en livraison', W / 2, y + 630);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = 'bold 64px "Courier New", monospace';
  ctx.fillText(v.code, W / 2, y + h - 190);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '500 30px Inter, Arial, sans-serif';
  ctx.fillText(`Valable jusqu'au ${formatDate(v.expiresAt)}`, W / 2, y + h - 120);
  ctx.fillText('elevenshop.fr — 1 seule utilisation', W / 2, y + h - 70);

  ctx.fillStyle = '#FFFC00';
  ctx.font = 'bold 40px Inter, Arial, sans-serif';
  ctx.fillText(`👻 Snap : ${siteConfig.social.snapchat}`, W / 2, H - 70);

  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

/* ── Surface à gratter ── */
function ScratchLayer({ onDone }: { onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const doneRef = useRef(false);
  const moves = useRef(0);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    const g = ctx.createLinearGradient(0, 0, rect.width, rect.height);
    g.addColorStop(0, '#9ca3af');
    g.addColorStop(0.5, '#e5e7eb');
    g.addColorStop(1, '#6b7280');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, rect.width, rect.height);
    // paillettes
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.6})`;
      ctx.fillRect(Math.random() * rect.width, Math.random() * rect.height, 2, 2);
    }
    ctx.fillStyle = 'rgba(20,20,20,0.75)';
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px "Bebas Neue", Impact, sans-serif';
    ctx.fillText('GRATTEZ ICI', rect.width / 2, rect.height / 2 - 6);
    ctx.font = '600 13px Inter, Arial, sans-serif';
    ctx.fillText('avec le doigt ou la souris', rect.width / 2, rect.height / 2 + 18);
  }, []);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  }, [onDone]);

  const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !drawing.current) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d')!;
    const p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    ctx.globalCompositeOperation = 'destination-out';
    // trait continu entre deux positions (un doigt rapide ne laisse pas de trous)
    ctx.lineWidth = 44;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo((last.current ?? p).x, (last.current ?? p).y);
    ctx.lineTo(p.x + 0.01, p.y);
    ctx.stroke();
    last.current = p;

    if (++moves.current % 6 === 0) {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let clear = 0;
      let total = 0;
      for (let i = 3; i < data.length; i += 4 * 40) {
        total++;
        if (data[i] === 0) clear++;
      }
      if (clear / total > 0.45) finish();
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full cursor-crosshair touch-none rounded-2xl"
      onPointerDown={(e) => {
        drawing.current = true;
        last.current = null;
        (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
        scratch(e);
      }}
      onPointerMove={scratch}
      onPointerUp={() => (drawing.current = false)}
      onPointerCancel={() => (drawing.current = false)}
    />
  );
}

function Confetti() {
  const pieces = Array.from({ length: 40 });
  const colors = ['#FF2A85', '#FF6B35', '#FBBF24', '#34D399', '#FAFAFA'];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {pieces.map((_, i) => (
        <span
          key={i}
          className="eleven-confetti"
          style={{
            left: `${(i * 37) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 10) * 0.08}s`,
            animationDuration: `${1.6 + (i % 5) * 0.25}s`,
          }}
        />
      ))}
      <style>{`
        .eleven-confetti { position:absolute; top:-12px; width:8px; height:14px; border-radius:2px;
          animation-name: eleven-fall; animation-timing-function: ease-in; animation-fill-mode: forwards; }
        @keyframes eleven-fall { to { transform: translateY(520px) rotate(540deg); opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .eleven-confetti { display:none; } }
      `}</style>
    </div>
  );
}

export default function ScratchGame() {
  const [loading, setLoading] = useState(true);
  const [voucher, setVoucher] = useState<Voucher | null>(null);
  const [nextPlayAt, setNextPlayAt] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'drawing' | 'scratching' | 'revealed'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [gameStatus, setGameStatus] = useState<'open' | 'ended' | 'upcoming'>('open');
  const gameCountdown = useCountdown(gameStatus === 'open' ? siteConfig.game.endsAt : null);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const countdown = useCountdown(phase === 'revealed' && voucher ? voucher.expiresAt : null);

  const remember = (v: Voucher) => {
    try {
      localStorage.setItem(VOUCHER_KEY, JSON.stringify(v));
    } catch {
      // navigation privée
    }
  };

  useEffect(() => {
    fetch('/api/game/play', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.window?.status) setGameStatus(d.window.status);
        if (!d.canPlay && d.voucher) {
          setVoucher(d.voucher);
          setNextPlayAt(d.nextPlayAt);
          setPhase('revealed');
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const play = async () => {
    setPhase('drawing');
    setError(null);
    try {
      const res = await fetch('/api/game/play', { method: 'POST' });
      const d = await res.json();
      if (d.voucher) {
        setVoucher(d.voucher);
        setNextPlayAt(d.nextPlayAt);
        remember(d.voucher);
        setPhase(res.ok ? 'scratching' : 'revealed');
      } else {
        if (d.window?.status) setGameStatus(d.window.status);
        setError(d.error || 'Le jeu est indisponible pour le moment.');
        setNextPlayAt(d.nextPlayAt || null);
        setPhase('idle');
      }
    } catch {
      setError('Connexion impossible, réessayez.');
      setPhase('idle');
    }
  };

  const copyCode = async () => {
    if (!voucher) return;
    try {
      await navigator.clipboard.writeText(voucher.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const shareTicket = async () => {
    if (!voucher) return;
    setSharing(true);
    try {
      const blob = await drawTicketImage(voucher);
      if (!blob) return;
      const file = new File([blob], `ticket-eleven-${voucher.code}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Mon ticket Eleven Shop',
          text: `J'ai gagné −${euros(voucher.amountCents)} chez Eleven Shop ! 👻 ${siteConfig.social.snapchat}`,
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
    } catch {
      // partage annulé
    } finally {
      setSharing(false);
    }
  };

  const win = voucher?.kind === 'win';
  const { winCents, consolationCents, validityHours } = siteConfig.game;

  return (
    <div className="mx-auto max-w-xl">
      {gameStatus === 'open' && gameCountdown && gameCountdown !== 'expiré' && (
        <p className="mb-4 text-center text-sm font-semibold text-primary">
          ⏳ Offre limitée : fin du jeu dans {gameCountdown}
        </p>
      )}

      {/* ── Ticket ── */}
      <div className="relative rounded-3xl border-2 border-primary/60 bg-surface-elevated p-5 shadow-glow sm:p-7">
        <div className="text-center">
          <p className="font-display text-2xl tracking-widest text-primary">ELEVEN SHOP</p>
          <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-white/50">Ticket à gratter</p>
        </div>

        <div className="relative mt-5 h-56 overflow-hidden rounded-2xl border border-white/10 bg-black/50 sm:h-64">
          {/* Résultat sous la couche à gratter */}
          {voucher && (phase === 'scratching' || phase === 'revealed') ? (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center">
              <p className="text-sm font-bold uppercase tracking-wider text-white">
                {win ? 'Gagné ! 🎉' : 'Pas le gros lot… mais cadeau 🎁'}
              </p>
              <p
                className={`font-display text-7xl leading-none sm:text-8xl ${
                  win ? 'text-primary' : 'text-warning'
                }`}
              >
                −{euros(voucher.amountCents)}
              </p>
              <p className="mt-1 text-xs text-white/70">sur votre commande en livraison</p>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <Sparkles className="h-8 w-8 text-primary" />
              <p className="text-sm text-white/80">
                Au moins <strong className="text-white">1 chance sur 3</strong> de gagner{' '}
                <strong className="text-primary">−{euros(winCents)}</strong> sur votre livraison.
                <br />
                Et si vous perdez : <strong className="text-warning">−{euros(consolationCents)}</strong> quand même !
              </p>
            </div>
          )}

          {phase === 'scratching' && <ScratchLayer onDone={() => setPhase('revealed')} />}
          {phase === 'revealed' && win && <Confetti />}
        </div>

        {/* Talon du ticket */}
        <div className="mt-5 border-t-2 border-dashed border-white/15 pt-4 text-center">
          {loading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" />
          ) : (phase === 'idle' || phase === 'drawing') && gameStatus !== 'open' ? (
            <p className="text-sm font-semibold text-white/80">
              {gameStatus === 'ended'
                ? 'Le jeu est terminé. Merci à tous les participants ! 🙏'
                : "Le jeu n'a pas encore commencé, revenez très vite !"}
            </p>
          ) : phase === 'idle' || phase === 'drawing' ? (
            <button
              type="button"
              onClick={play}
              disabled={phase === 'drawing'}
              className="btn-pill btn-pill-primary inline-flex items-center gap-2 px-8 py-3 text-base font-bold disabled:opacity-60"
            >
              {phase === 'drawing' ? <Loader2 className="h-5 w-5 animate-spin" /> : '🎰'}
              <span>Tenter ma chance</span>
            </button>
          ) : phase === 'scratching' ? (
            <button
              type="button"
              onClick={() => setPhase('revealed')}
              className="text-xs text-white/50 underline hover:text-white"
            >
              Tout gratter d&apos;un coup
            </button>
          ) : voucher ? (
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-white/50">Votre code</p>
              <button
                type="button"
                onClick={copyCode}
                className="inline-flex items-center gap-2 rounded-xl bg-black/50 px-4 py-2 font-mono text-lg font-bold text-white hover:bg-black/70"
              >
                {voucher.code}
                {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4 text-white/50" />}
              </button>
              <p className="text-xs text-white/60">
                Valable jusqu&apos;au {formatDate(voucher.expiresAt)}
                {countdown && countdown !== 'expiré' && (
                  <span className="block font-semibold text-primary">⏳ encore {countdown}</span>
                )}
                {countdown === 'expiré' && <span className="block font-semibold text-error">Ce bon a expiré</span>}
              </p>
            </div>
          ) : null}
          {error && <p className="mt-3 text-xs text-error">{error}</p>}
        </div>
      </div>

      {/* ── Actions après le grattage ── */}
      {phase === 'revealed' && voucher && (
        <div className="mt-6 space-y-3">
          <Link
            href="/catalogue"
            onClick={() => remember(voucher)}
            className="btn-pill btn-pill-primary flex w-full items-center justify-center gap-2 py-3.5 text-base font-bold"
          >
            <ShoppingBag className="h-5 w-5" />
            <span>Commander maintenant avec −{euros(voucher.amountCents)}</span>
          </Link>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={shareTicket}
              disabled={sharing}
              className="btn-pill btn-pill-outline flex items-center justify-center gap-2 py-3 text-sm"
            >
              {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span>Enregistrer / partager le ticket</span>
            </button>
            <a
              href={SNAP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-full bg-[#FFFC00] py-3 text-sm font-bold text-black hover:brightness-95"
            >
              👻 <span>Envoyer sur notre Snapchat</span>
            </a>
          </div>
          <p className="text-center text-xs text-white/50">
            Le code est déjà enregistré : il s&apos;applique tout seul à votre commande sur ce téléphone.
          </p>
        </div>
      )}

      {/* ── Règlement ── */}
      <details className="mt-10 rounded-2xl border border-white/10 bg-surface p-4 text-xs text-white/60">
        <summary className="cursor-pointer font-semibold text-white/80">Règlement du jeu</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-4">
          <li>Jeu gratuit et sans obligation d&apos;achat, organisé par Eleven Shop (Roanne).</li>
          <li>
            Opération limitée : jeu ouvert du {formatDate(siteConfig.game.startsAt)} au{' '}
            {formatDate(siteConfig.game.endsAt)} (heure de Paris).
          </li>
          <li>Une partie par personne et par appareil pendant l&apos;opération.</li>
          <li>
            Chaque ticket est gagnant : bon de −{euros(winCents)} (probabilité réelle : 50 %, soit au moins 1 chance
            sur 3) ou bon de −{euros(consolationCents)} (50 %).
          </li>
          <li>
            Bon valable {validityHours} h après la partie, sur une seule commande en livraison passée sur
            elevenshop.fr, non cumulable, non échangeable contre de l&apos;argent. Le minimum de commande reste dû.
          </li>
          <li>Le bon est annulé et redevient utilisable si la commande est annulée avant livraison.</li>
          <li>Eleven Shop peut annuler un bon obtenu par fraude (multiplication des parties, code falsifié).</li>
        </ul>
      </details>
    </div>
  );
}
