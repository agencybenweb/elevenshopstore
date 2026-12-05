'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { siteConfig } from '@/config/site';
import { GAME_ROUND, GAME_VOUCHER_KEY, OLD_GAME_VOUCHER_KEYS } from '@/lib/game-keys';
import { Fx } from './fx';
import { Check, Copy, Download, Loader2, ShoppingBag, Sparkles } from 'lucide-react';

type Voucher = { code: string; kind: 'win' | 'consolation'; amountCents: number; expiresAt: string };

const SNAP_URL = `https://www.snapchat.com/add/${siteConfig.social.snapchat}`;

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
  // null au premier rendu : évite un écart serveur/navigateur (erreur d'hydratation)
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!iso) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [iso]);
  if (!iso || now === null) return null;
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

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── Inclinaison 3D : souris sur ordinateur, gyroscope sur téléphone ── */
function useTilt(ref: React.RefObject<HTMLDivElement | null>, enabled: boolean) {
  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    let pointerAt = 0;
    let base: { b: number; g: number } | null = null;
    let raf = 0;

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2);
      const ny = (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2);
      target.x = Math.max(-1, Math.min(1, nx));
      target.y = Math.max(-1, Math.min(1, ny));
      pointerAt = performance.now();
    };
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      if (!base) base = { b: e.beta, g: e.gamma };
      // la position de départ devient le "neutre", et on la rattrape doucement
      base.b += (e.beta - base.b) * 0.01;
      base.g += (e.gamma - base.g) * 0.01;
      target.x = Math.max(-1, Math.min(1, (e.gamma - base.g) / 20));
      target.y = Math.max(-1, Math.min(1, (e.beta - base.b) / 20));
      pointerAt = performance.now();
    };

    const loop = (t: number) => {
      let tx = target.x;
      let ty = target.y;
      if (!enabledRef.current) {
        tx = 0;
        ty = 0;
      } else if (t - pointerAt > 2500) {
        // au repos : léger balancement
        tx = Math.sin(t / 1400) * 0.35;
        ty = Math.cos(t / 1900) * 0.25;
      }
      cur.x += (tx - cur.x) * 0.08;
      cur.y += (ty - cur.y) * 0.08;
      el.style.setProperty('--ry', `${cur.x * 16}deg`);
      el.style.setProperty('--rx', `${-cur.y * 14}deg`);
      el.style.setProperty('--mx', `${50 + cur.x * 45}%`);
      el.style.setProperty('--my', `${50 + cur.y * 45}%`);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    window.addEventListener('pointermove', onPointer);
    window.addEventListener('deviceorientation', onOrient);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('deviceorientation', onOrient);
    };
  }, [ref]);
}

/* ── Surface à gratter (aluminium + paillettes) ── */
function paintFoil(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#8b9099');
  g.addColorStop(0.25, '#e9ebef');
  g.addColorStop(0.5, '#a7adb7');
  g.addColorStop(0.75, '#f4f5f7');
  g.addColorStop(1, '#7d838d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // reflets diagonaux
  ctx.save();
  ctx.globalAlpha = 0.18;
  for (let x = -h; x < w; x += 26) {
    ctx.fillStyle = x % 52 === 0 ? '#ffffff' : '#5b616b';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 10, 0);
    ctx.lineTo(x + 10 + h, h);
    ctx.lineTo(x + h, h);
    ctx.fill();
  }
  ctx.restore();

  // motif ELEVEN en relief
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.32);
  ctx.font = 'bold 20px "Bebas Neue", Impact, sans-serif';
  ctx.textAlign = 'center';
  for (let y = -h; y < h; y += 34) {
    for (let x = -w; x < w; x += 96) {
      const ox = (y / 34) % 2 ? 48 : 0;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillText('ELEVEN ★', x + ox + 1, y + 1);
      ctx.fillStyle = 'rgba(60,64,72,0.22)';
      ctx.fillText('ELEVEN ★', x + ox, y);
    }
  }
  ctx.restore();

  // grain
  for (let i = 0; i < 900; i++) {
    const v = Math.random();
    ctx.fillStyle = v > 0.5 ? `rgba(255,255,255,${v * 0.5})` : `rgba(40,44,52,${v * 0.25})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }

  // étiquette centrale
  const lw = Math.min(250, w - 40);
  ctx.save();
  ctx.shadowColor = 'rgba(255,42,133,0.6)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = 'rgba(16,16,18,0.88)';
  ctx.beginPath();
  ctx.roundRect(w / 2 - lw / 2, h / 2 - 38, lw, 76, 18);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#FF2A85';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(w / 2 - lw / 2, h / 2 - 38, lw, 76, 18);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FF2A85';
  ctx.font = 'bold 34px "Bebas Neue", Impact, sans-serif';
  ctx.fillText('GRATTEZ ICI', w / 2, h / 2 + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '600 12px Inter, Arial, sans-serif';
  ctx.fillText('avec le doigt ou la souris', w / 2, h / 2 + 24);
}

function ScratchLayer({
  onDone,
  fx,
  locked,
}: {
  onDone: () => void;
  fx: React.RefObject<Fx | null>;
  locked: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const doneRef = useRef(false);
  const moves = useRef(0);
  const last = useRef<{ x: number; y: number } | null>(null);
  const buzzAt = useRef(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.offsetWidth;
    const h = canvas.offsetHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    paintFoil(ctx, w, h);
  }, []);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    drawing.current = false;
    setFading(true);
    setTimeout(onDone, 420);
  }, [onDone]);

  const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !drawing.current) return;
    const rect = canvas.getBoundingClientRect();
    const k = canvas.offsetWidth / rect.width;
    const ctx = canvas.getContext('2d')!;
    const p = { x: (e.clientX - rect.left) * k, y: (e.clientY - rect.top) * k };
    const from = last.current ?? p;
    ctx.globalCompositeOperation = 'destination-out';
    // pièce qui gratte : bord irrégulier, points intermédiaires (un doigt rapide ne laisse pas de trous)
    const dist = Math.hypot(p.x - from.x, p.y - from.y);
    const steps = Math.max(1, Math.ceil(dist / 5));
    for (let i = 1; i <= steps; i++) {
      const x = from.x + ((p.x - from.x) * i) / steps;
      const y = from.y + ((p.y - from.y) * i) / steps;
      ctx.beginPath();
      ctx.arc(x, y, 19 + Math.random() * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30, 3 + Math.random() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    last.current = p;

    if (dist > 2) fx.current?.flakes(e.clientX, e.clientY, Math.min(4, 1 + Math.floor(dist / 8)));
    const now = performance.now();
    if (now - buzzAt.current > 70) {
      buzzAt.current = now;
      navigator.vibrate?.(4);
    }

    if (++moves.current % 6 === 0) {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let clear = 0;
      let total = 0;
      for (let i = 3; i < data.length; i += 4 * 40) {
        total++;
        if (data[i] === 0) clear++;
      }
      if (clear / total > 0.5) finish();
    }
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 h-full w-full cursor-crosshair touch-none rounded-2xl transition-all duration-500 ${
          fading ? 'scale-110 opacity-0 blur-sm' : ''
        } ${locked ? 'pointer-events-none' : ''}`}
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
      {!fading && (
        <button
          type="button"
          onClick={finish}
          className="absolute bottom-2 right-3 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[10px] text-white/70 hover:text-white"
        >
          Tout gratter
        </button>
      )}
    </>
  );
}

type Phase = 'idle' | 'drawing' | 'scratching' | 'revealed';

export default function ScratchGame() {
  const [loading, setLoading] = useState(true);
  const [voucher, setVoucher] = useState<Voucher | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [fanfare, setFanfare] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [gameStatus, setGameStatus] = useState<'open' | 'ended' | 'upcoming'>('open');
  const gameCountdown = useCountdown(gameStatus === 'open' ? siteConfig.game.endsAt : null);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const countdown = useCountdown(phase === 'revealed' && voucher ? voucher.expiresAt : null);

  const tiltRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<Fx | null>(null);
  const spinRef = useRef<gsap.core.Tween | null>(null);
  const floatRef = useRef<gsap.core.Tween | null>(null);

  useTilt(tiltRef, phase !== 'scratching');

  /* moteur de particules plein écran */
  useEffect(() => {
    if (!fxCanvasRef.current || prefersReducedMotion()) return;
    const fx = new Fx(fxCanvasRef.current);
    fxRef.current = fx;
    window.addEventListener('resize', fx.resize);
    return () => {
      window.removeEventListener('resize', fx.resize);
      fx.destroy();
      fxRef.current = null;
    };
  }, []);

  /* la carte flotte tant qu'on ne gratte pas */
  useEffect(() => {
    const card = cardRef.current;
    if (!card || prefersReducedMotion()) return;
    if (phase === 'scratching') {
      floatRef.current?.kill();
      gsap.to(card, { y: 0, duration: 0.3 });
      return;
    }
    floatRef.current = gsap.to(card, { y: -12, duration: 2.2, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    return () => {
      floatRef.current?.kill();
    };
  }, [phase]);

  const remember = (v: Voucher) => {
    try {
      localStorage.setItem(GAME_VOUCHER_KEY, JSON.stringify(v));
    } catch {
      // navigation privée
    }
  };

  useEffect(() => {
    try {
      OLD_GAME_VOUCHER_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch {
      // stockage indisponible
    }
    fetch('/api/game/play', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.window?.status) setGameStatus(d.window.status);
        if (!d.canPlay && d.voucher) {
          setVoucher(d.voucher);
          setPhase('revealed');
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  /* rotation rapide pendant le tirage, puis atterrissage face visible */
  const startSpin = () => {
    const card = cardRef.current;
    if (!card || prefersReducedMotion()) return;
    spinRef.current?.kill();
    gsap.set(card, { rotationY: 0 });
    gsap.to(card, { scale: 0.92, duration: 0.25, ease: 'power2.out' });
    spinRef.current = gsap.to(card, { rotationY: '+=360', duration: 0.45, ease: 'none', repeat: -1 });
  };
  const landSpin = (onLanded?: () => void) => {
    const card = cardRef.current;
    spinRef.current?.kill();
    spinRef.current = null;
    if (!card || prefersReducedMotion()) {
      onLanded?.();
      return;
    }
    const current = Number(gsap.getProperty(card, 'rotationY')) || 0;
    const end = Math.ceil(current / 360) * 360 + 720;
    gsap.to(card, {
      rotationY: end,
      scale: 1,
      duration: 1.3,
      ease: 'power3.out',
      onComplete: () => {
        gsap.set(card, { rotationY: 0 });
        onLanded?.();
      },
    });
  };

  const play = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setEmailError('Entrez une adresse e-mail valide.');
      return;
    }
    setPhase('drawing');
    startSpin();
    try {
      const [res] = await Promise.all([
        fetch('/api/game/play', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim() }),
        }),
        new Promise((r) => setTimeout(r, 900)), // laisse tourner la carte un instant
      ]);
      const d = await res.json();
      if (d.voucher) {
        setVoucher(d.voucher);
        remember(d.voucher);
        setSpinning(true);
        landSpin(() => setSpinning(false));
        setPhase(res.ok ? 'scratching' : 'revealed');
      } else {
        landSpin();
        if (d.window?.status) setGameStatus(d.window.status);
        if (d.field === 'email') setEmailError(d.error);
        else setError(d.error || 'Le jeu est indisponible pour le moment.');
        setPhase('idle');
      }
    } catch {
      landSpin();
      setError('Connexion impossible, réessayez.');
      setPhase('idle');
    }
  };

  /* grand final */
  const reveal = useCallback(() => {
    setPhase('revealed');
    setFanfare(true);
    const isWin = voucher?.kind === 'win';
    navigator.vibrate?.(isWin ? [40, 60, 40, 60, 120] : [30, 40, 50]);
    const card = cardRef.current;
    if (!card || prefersReducedMotion()) return;
    const r = card.getBoundingClientRect();
    const tl = gsap.timeline();
    tl.to(card, { scale: 1.08, z: 60, duration: 0.25, ease: 'back.out(3)' });
    if (isWin) {
      tl.to(card, { rotationY: 360, duration: 0.9, ease: 'power3.inOut' }, '<0.05');
      tl.call(() => fxRef.current?.burst(r.left + r.width / 2, r.top + r.height / 2, true), [], '-=0.45');
    } else {
      tl.to(card, { rotationX: -12, duration: 0.18, ease: 'power2.out' })
        .to(card, { rotationX: 0, duration: 0.6, ease: 'elastic.out(1, 0.4)' });
      tl.call(() => fxRef.current?.burst(r.left + r.width / 2, r.top + r.height / 3, false), [], '<');
    }
    tl.to(card, { scale: 1, z: 0, duration: 0.6, ease: 'power2.out' });
    tl.set(card, { rotationY: 0 });
  }, [voucher]);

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
  const { winCents, consolationCents, validityHours, winChance } = siteConfig.game;
  const oneIn = Math.round(1 / winChance);
  const showResult = !!voucher && (phase === 'scratching' || phase === 'revealed');

  return (
    <div className="mx-auto max-w-xl">
      <canvas ref={fxCanvasRef} className="pointer-events-none fixed inset-0 z-[60] h-full w-full" aria-hidden />

      {gameStatus === 'open' && gameCountdown && gameCountdown !== 'expiré' && (
        <p className="mb-4 text-center text-sm font-semibold text-primary">
          ⏳ Offre limitée : fin du jeu dans {gameCountdown}
        </p>
      )}

      {/* ── Ticket 3D ── */}
      <div className="t3d-stage relative">
        <div
          className={`t3d-rays ${phase === 'revealed' ? 't3d-rays-on' : ''} ${win ? 't3d-rays-win' : ''}`}
          aria-hidden
        />
        <div ref={tiltRef} className="t3d-tilt">
          <div ref={cardRef} className="t3d-card">
            {/* épaisseur du carton */}
            <div className="t3d-edge" style={{ transform: 'translateZ(-3px)' }} aria-hidden />
            <div className="t3d-edge" style={{ transform: 'translateZ(-6px)' }} aria-hidden />
            <div className="t3d-edge" style={{ transform: 'translateZ(-9px)' }} aria-hidden />

            {/* dos du ticket */}
            <div className="t3d-back" aria-hidden>
              <div className="t3d-back-inner">
                <span className="font-display text-6xl tracking-widest text-white">ELEVEN</span>
                <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.4em] text-white/70">
                  Ticket à gratter
                </span>
                <span className="mt-5 text-5xl">🎰</span>
              </div>
            </div>

            {/* face du ticket */}
            <div className="t3d-front">
              <div className="relative text-center" style={{ transform: 'translateZ(28px)' }}>
                <p className="font-display text-2xl tracking-widest text-primary">ELEVEN SHOP</p>
                <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-white/50">
                  Ticket à gratter · Session {GAME_ROUND}
                </p>
              </div>

              <div className="relative mt-5 h-56 overflow-hidden rounded-2xl border border-white/10 bg-black/60 sm:h-64">
                {showResult ? (
                  <div className="t3d-result flex h-full flex-col items-center justify-center px-4 text-center">
                    <p className="text-sm font-bold uppercase tracking-wider text-white">
                      {win ? 'Gagné ! 🎉' : 'Pas le gros lot… mais cadeau 🎁'}
                    </p>
                    <p
                      className={`t3d-amount font-display text-7xl leading-none sm:text-8xl ${
                        win ? 't3d-amount-win' : 't3d-amount-gift'
                      } ${fanfare ? 't3d-slam' : ''}`}
                    >
                      −{euros(voucher.amountCents)}
                    </p>
                    <p className="mt-1 text-xs text-white/70">sur votre commande en livraison</p>
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                    <Sparkles className="h-8 w-8 text-primary" />
                    <p className="text-sm text-white/80">
                      <strong className="text-white">1 chance sur {oneIn}</strong> de gagner{' '}
                      <strong className="text-primary">−{euros(winCents)}</strong> sur votre livraison.
                      <br />
                      Et sinon : un <strong className="text-warning">lot surprise 🎁</strong> quand même !
                    </p>
                  </div>
                )}

                {phase === 'scratching' && <ScratchLayer onDone={reveal} fx={fxRef} locked={spinning} />}
              </div>

              {/* talon */}
              <div
                className="relative mt-5 border-t-2 border-dashed border-white/15 pt-4 text-center"
                style={{ transform: 'translateZ(18px)' }}
              >
                {loading ? (
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" />
                ) : phase === 'revealed' && voucher ? (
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
                ) : phase === 'scratching' ? (
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
                    Grattez la zone argentée ✨
                  </p>
                ) : gameStatus !== 'open' ? (
                  <p className="text-sm font-semibold text-white/80">
                    {gameStatus === 'ended'
                      ? 'Le jeu est terminé. Merci à tous les participants ! 🙏'
                      : "Le jeu n'a pas encore commencé, revenez très vite !"}
                  </p>
                ) : (
                  <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
                    100 % gagnant · 1 ticket par personne
                  </p>
                )}
              </div>

              <div className="t3d-holo" aria-hidden />
              <div className="t3d-glare" aria-hidden />
            </div>
          </div>
        </div>
        <div className="t3d-shadow" aria-hidden />
      </div>

      {/* ── Inscription : e-mail obligatoire ── */}
      {!loading && gameStatus === 'open' && (phase === 'idle' || phase === 'drawing') && (
        <form onSubmit={play} className="mt-8 space-y-3" noValidate>
          <label htmlFor="game-email" className="block text-center text-sm font-semibold text-white">
            Votre adresse e-mail pour jouer
          </label>
          <input
            id="game-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setEmailError(null);
            }}
            placeholder="prenom.nom@gmail.com"
            disabled={phase === 'drawing'}
            className={`w-full rounded-2xl border bg-surface-elevated px-4 py-3.5 text-center text-base text-white placeholder:text-white/30 focus:outline-none ${
              emailError ? 'border-error' : 'border-white/15 focus:border-primary'
            }`}
          />
          {emailError && <p className="text-center text-xs text-error">{emailError}</p>}
          <button
            type="submit"
            disabled={phase === 'drawing'}
            className="btn-pill btn-pill-primary flex w-full items-center justify-center gap-2 py-3.5 text-base font-bold disabled:opacity-60"
          >
            {phase === 'drawing' ? <Loader2 className="h-5 w-5 animate-spin" /> : '🎰'}
            <span>{phase === 'drawing' ? 'Tirage en cours…' : 'Obtenir mon ticket'}</span>
          </button>
          <p className="text-center text-[11px] text-white/45">
            Une seule partie par adresse e-mail. Adresse utilisée uniquement pour le jeu (voir{' '}
            <Link href="/confidentialite" className="underline">
              confidentialité
            </Link>
            ).
          </p>
        </form>
      )}
      {error && <p className="mt-3 text-center text-xs text-error">{error}</p>}

      {/* ── Actions après le grattage ── */}
      {phase === 'revealed' && voucher && (
        <div className="mt-8 space-y-3">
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
            Opération limitée : jeu ouvert jusqu&apos;au {formatDate(siteConfig.game.endsAt)} (heure de Paris).
          </li>
          <li>
            Une seule partie par personne : une adresse e-mail valide est demandée (adresses jetables refusées), et une
            seule partie par appareil.
          </li>
          <li>
            Chaque ticket est gagnant : bon de −{euros(winCents)} (probabilité : {Math.round(winChance * 100)} %, soit 1
            chance sur {oneIn}) ou bon de −{euros(consolationCents)} ({Math.round((1 - winChance) * 100)} %).
          </li>
          <li>
            Bon valable {validityHours} h après la partie, sur une seule commande en livraison passée sur
            elevenshop.fr, non cumulable, non échangeable contre de l&apos;argent. Le minimum de commande reste dû.
          </li>
          <li>Le bon est annulé et redevient utilisable si la commande est annulée avant livraison.</li>
          <li>Les bons obtenus lors d&apos;une session précédente du jeu ne sont plus valables.</li>
          <li>
            Eleven Shop peut annuler un bon obtenu par fraude (multiplication des parties ou des adresses e-mail, code
            falsifié).
          </li>
        </ul>
      </details>

      <style>{`
        .t3d-stage { perspective: 1100px; padding: 8px 0 26px; }
        .t3d-tilt {
          transform-style: preserve-3d;
          transform: rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
          --mx: 50%; --my: 50%;
        }
        .t3d-card { position: relative; transform-style: preserve-3d; border-radius: 1.5rem; }
        .t3d-front {
          position: relative; transform-style: preserve-3d; backface-visibility: hidden;
          border-radius: 1.5rem; padding: 1.25rem;
          background:
            radial-gradient(120% 80% at 50% 0%, rgba(255,42,133,0.16), transparent 60%),
            linear-gradient(160deg, #1b1b1f, #101012 60%, #1a0c14);
          border: 2px solid rgba(255,42,133,0.7);
          box-shadow: 0 0 40px rgba(255,42,133,0.25), inset 0 1px 0 rgba(255,255,255,0.08);
        }
        @media (min-width: 640px) { .t3d-front { padding: 1.75rem; } }
        .t3d-edge {
          position: absolute; inset: 0; border-radius: 1.5rem;
          background: linear-gradient(160deg, #a3124f, #4a0a26);
        }
        .t3d-back {
          position: absolute; inset: 0; border-radius: 1.5rem; backface-visibility: hidden;
          transform: rotateY(180deg) translateZ(12px);
          background:
            repeating-linear-gradient(45deg, rgba(255,255,255,0.06) 0 12px, transparent 12px 24px),
            linear-gradient(135deg, #FF2A85, #b3135a 55%, #FF6B35);
          border: 2px solid rgba(255,255,255,0.25);
          display: flex; align-items: center; justify-content: center;
        }
        .t3d-back-inner { display: flex; flex-direction: column; align-items: center; }
        .t3d-holo, .t3d-glare { position: absolute; inset: 0; border-radius: 1.5rem; pointer-events: none; }
        .t3d-holo {
          background: linear-gradient(115deg, transparent 20%, rgba(255,42,133,0.35) 33%, rgba(96,165,250,0.3) 43%,
            rgba(52,211,153,0.28) 53%, rgba(251,191,36,0.32) 63%, transparent 78%);
          background-size: 260% 260%;
          background-position: var(--mx) var(--my);
          mix-blend-mode: color-dodge; opacity: 0.45;
        }
        .t3d-glare {
          background: radial-gradient(circle at var(--mx) var(--my), rgba(255,255,255,0.28), transparent 45%);
          mix-blend-mode: overlay;
        }
        .t3d-shadow {
          margin: 10px auto 0; height: 22px; width: 78%; border-radius: 50%;
          background: radial-gradient(closest-side, rgba(255,42,133,0.45), transparent);
          filter: blur(8px);
        }
        .t3d-rays {
          position: absolute; left: 50%; top: 45%; width: 190%; aspect-ratio: 1; pointer-events: none;
          transform: translate(-50%, -50%) scale(0.4); opacity: 0;
          background: repeating-conic-gradient(from 0deg, rgba(251,191,36,0.22) 0deg 8deg, transparent 8deg 22deg);
          -webkit-mask: radial-gradient(closest-side, #000 25%, transparent 72%);
          mask: radial-gradient(closest-side, #000 25%, transparent 72%);
          transition: opacity 0.8s ease, transform 1s cubic-bezier(.2,1.4,.4,1);
          animation: t3d-spin 18s linear infinite;
        }
        .t3d-rays-win { background: repeating-conic-gradient(from 0deg, rgba(255,42,133,0.3) 0deg 8deg,
          rgba(251,191,36,0.18) 8deg 12deg, transparent 12deg 22deg); }
        .t3d-rays-on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        @keyframes t3d-spin { to { rotate: 360deg; } }
        .t3d-amount {
          background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
          filter: drop-shadow(0 4px 18px rgba(0,0,0,0.6));
        }
        .t3d-amount-win { background-image: linear-gradient(100deg, #FF2A85 30%, #fff 45%, #FBBF24 55%, #FF2A85 70%); }
        .t3d-amount-gift { background-image: linear-gradient(100deg, #FBBF24 30%, #fff 45%, #FBBF24 60%); }
        .t3d-slam { animation: t3d-slam 0.9s cubic-bezier(.2,1.6,.4,1) both, t3d-shine 2.4s 0.6s ease-in-out infinite; }
        @keyframes t3d-slam {
          0% { transform: scale(2.8); opacity: 0; filter: blur(8px); }
          60% { opacity: 1; filter: blur(0); }
          100% { transform: scale(1); }
        }
        @keyframes t3d-shine { 0% { background-position: 100% 0; } 100% { background-position: -100% 0; } }
        @media (prefers-reduced-motion: reduce) {
          .t3d-tilt { transform: none; }
          .t3d-rays, .t3d-slam { animation: none; }
        }
      `}</style>
    </div>
  );
}
