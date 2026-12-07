'use client';

/**
 * Eleven Rush — cinématique d'intro plein écran (façon jeu vidéo).
 * 1. Écran « appuie pour entrer » (nécessaire pour avoir le son).
 * 2. Cinématique ~5 s : « Eleven Shop présente », Roanne de nuit, le Capitaine passe
 *    en trombe, le titre s'écrase à l'écran.
 * 3. Écran titre : « appuie pour jouer ».
 * Toujours passable. Purement visuel : n'a aucun lien avec le score.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Renderer, type Sfx } from './draw';

const PINK = '#FF2A85';
const AMBER = '#FBBF24';
const FONT = '"Bebas Neue", Impact, sans-serif';

type Bld = { x: number; w: number; h: number; win: [number, number, boolean][] };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; c: string; s: number };

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function skyline(seed: number, span: number, minH: number, maxH: number, unit: number): Bld[] {
  const r = rand(seed);
  const out: Bld[] = [];
  let x = 0;
  while (x < span) {
    const w = unit * (2.2 + r() * 3.5);
    const h = minH + r() * (maxH - minH);
    const win: [number, number, boolean][] = [];
    const step = unit * 0.9;
    for (let wy = step; wy < h - step; wy += step) {
      for (let wx = step * 0.5; wx < w - step * 0.6; wx += step * 0.8) {
        if (r() < 0.5) win.push([wx, wy, r() < 0.35]);
      }
    }
    out.push({ x, w, h, win });
    x += w + unit * (0.15 + r() * 0.6);
  }
  return out;
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export default function RushIntro({
  sfx,
  subtitle,
  onDone,
}: {
  sfx: Sfx;
  subtitle: string;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<'gate' | 'movie' | 'out'>('gate');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tRef = useRef(0); // secondes écoulées dans la cinématique
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // bloque le défilement de la page pendant l'intro
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const finish = () => {
    if (phaseRef.current === 'out') return;
    setPhase('out');
    sfx.ready();
    setTimeout(() => doneRef.current(), 450);
  };

  const start = () => {
    sfx.unlock();
    tRef.current = 0;
    setPhase('movie');
    sfx.ambience();
    sfx.whoosh(1.55);
    sfx.boom(3.55);
    sfx.boom(3.85);
  };

  // tape pendant la cinématique : saute au titre ; sur le titre : on joue
  const onTap = () => {
    if (phaseRef.current === 'gate') return start();
    if (phaseRef.current !== 'movie') return;
    if (tRef.current < 4.4) tRef.current = 4.4;
    else finish();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') finish();
      else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        onTap();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Rendu de la cinématique ── */
  useEffect(() => {
    if (phase === 'gate') return;
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const r = new Renderer();
    let cw = 0;
    let ch = 0;
    let layers: { list: Bld[]; span: number; f: number; color: string; lit: string }[] = [];
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = window.innerWidth;
      ch = window.innerHeight;
      c.width = Math.round(cw * dpr);
      c.height = Math.round(ch * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const u = Math.max(14, Math.min(cw, ch) / 26);
      const span = cw + 400;
      layers = [
        { list: skyline(7, span, ch * 0.12, ch * 0.3, u * 1.1), span, f: 0.15, color: '#1d0b25', lit: 'rgba(251,191,36,0.35)' },
        { list: skyline(19, span, ch * 0.08, ch * 0.22, u * 1.4), span, f: 0.4, color: '#10081a', lit: 'rgba(255,190,110,0.7)' },
        { list: skyline(31, span, ch * 0.04, ch * 0.12, u * 1.9), span, f: 0.9, color: '#07040a', lit: 'rgba(255,42,133,0.65)' },
      ];
    };
    resize();
    window.addEventListener('resize', resize);
    const stars = (() => {
      const rr = rand(3);
      return Array.from({ length: 140 }, () => ({ x: rr(), y: rr() * 0.6, s: rr() * 1.8 + 0.4, p: rr() * 6.3 }));
    })();
    const sparks: Spark[] = [];
    const burst = (x: number, y: number, n: number, pow: number) => {
      const cols = [PINK, AMBER, '#fff', '#ff7ab8'];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = pow * (0.3 + Math.random());
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 40 + Math.random() * 40, c: cols[i % 4], s: 2 + Math.random() * 3 });
      }
    };
    let cam = 0;
    let shake = 0;
    let flash = 0;
    let boomed1 = false;
    let boomed2 = false;
    let last = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (phaseRef.current !== 'out') tRef.current += dt;
      const t = tRef.current;
      r.t++;
      const S = Math.min(6.5, Math.max(2.6, Math.min(cw, ch) / 120));
      const gy = ch * 0.8;

      // caméra : défile vite, ralentit sur le titre
      const speed = t < 3.6 ? 9 : 2.2;
      cam += speed * dt * 60;

      ctx.save();
      if (shake > 0) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        shake *= 0.88;
      }

      /* ciel */
      const g = ctx.createLinearGradient(0, 0, 0, gy);
      g.addColorStop(0, '#05030a');
      g.addColorStop(0.6, '#1a0820');
      g.addColorStop(1, '#45102f');
      ctx.fillStyle = g;
      ctx.fillRect(-30, -30, cw + 60, gy + 30);
      for (const st of stars) {
        const x = (((st.x * cw - cam * 0.02) % cw) + cw) % cw;
        ctx.globalAlpha = 0.3 + 0.4 * Math.sin(r.t / 30 + st.p);
        ctx.fillStyle = '#fff';
        ctx.fillRect(x, st.y * ch, st.s, st.s);
      }
      ctx.globalAlpha = 1;
      // lune
      const mr = Math.min(cw, ch) * 0.09;
      ctx.save();
      ctx.shadowColor = AMBER;
      ctx.shadowBlur = mr;
      ctx.fillStyle = '#ffe7a3';
      ctx.beginPath();
      ctx.arc(cw * 0.78, ch * 0.18, mr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(200,160,90,0.35)';
      ctx.beginPath();
      ctx.arc(cw * 0.78 - mr * 0.3, ch * 0.18 - mr * 0.2, mr * 0.2, 0, Math.PI * 2);
      ctx.arc(cw * 0.78 + mr * 0.35, ch * 0.18 + mr * 0.3, mr * 0.13, 0, Math.PI * 2);
      ctx.fill();
      // halo de la ville
      const halo = ctx.createLinearGradient(0, gy - ch * 0.4, 0, gy);
      halo.addColorStop(0, 'rgba(255,42,133,0)');
      halo.addColorStop(1, 'rgba(255,42,133,0.3)');
      ctx.fillStyle = halo;
      ctx.fillRect(-30, gy - ch * 0.4, cw + 60, ch * 0.4);
      // immeubles en parallaxe
      for (const L of layers) {
        const off = (cam * L.f) % L.span;
        for (let rep = 0; rep < 2; rep++) {
          for (const b of L.list) {
            const x = b.x - off + rep * L.span;
            if (x > cw + 20 || x + b.w < -20) continue;
            ctx.fillStyle = L.color;
            ctx.fillRect(x, gy - b.h, b.w, b.h + 1);
            for (const [wx, wy, on] of b.win) {
              ctx.fillStyle = on ? L.lit : 'rgba(255,255,255,0.035)';
              ctx.fillRect(x + wx, gy - b.h + wy, Math.max(3, b.w / 12), Math.max(4, b.w / 9));
            }
          }
        }
      }

      /* sol : grille synthwave */
      ctx.fillStyle = '#07030b';
      ctx.fillRect(-30, gy, cw + 60, ch - gy + 30);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-30, gy, cw + 60, ch - gy + 30);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,42,133,0.45)';
      ctx.lineWidth = 1.2;
      const depth = ch - gy;
      const phaseZ = (cam * 0.02) % 1;
      for (let i = 0; i < 14; i++) {
        const z = (i + 1 - phaseZ) / 14;
        const y = gy + depth * z * z;
        ctx.globalAlpha = z;
        ctx.beginPath();
        ctx.moveTo(-30, y);
        ctx.lineTo(cw + 30, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.5;
      const vx = cw / 2;
      for (let i = -16; i <= 16; i++) {
        ctx.beginPath();
        ctx.moveTo(vx + i * cw * 0.02, gy);
        ctx.lineTo(vx + i * cw * 0.16, ch + 30);
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.shadowColor = PINK;
      ctx.shadowBlur = 18;
      ctx.fillStyle = PINK;
      ctx.fillRect(-30, gy - 1.5, cw + 60, 3);
      ctx.restore();

      /* lignes de vitesse */
      if (t > 1.3 && t < 3.8) {
        const k = Math.sin(clamp01((t - 1.3) / 2.5) * Math.PI);
        ctx.strokeStyle = `rgba(255,255,255,${0.35 * k})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 18; i++) {
          const y = ((i * 97.3) % 1) * ch * 0.7 + ch * 0.08 + ((i * 53) % 40);
          const len = 80 + ((i * 37) % 160);
          const x = cw - ((cam * (1.6 + (i % 3) * 0.5) + i * 211) % (cw + len));
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + len, y);
          ctx.stroke();
        }
      }

      /* le Capitaine */
      if (t > 1.5) {
        if (r.t % 14 === 0) r.lastFlap = r.t;
        const fly = ease((t - 1.5) / 1.9); // arrivée
        const rise = ease((t - 3.6) / 0.9); // monte au-dessus du titre
        const x = -cw * 0.25 + fly * cw * 0.75;
        const y0 = ch * 0.48 + Math.sin(r.t / 18) * S * 3;
        const y = y0 - rise * (ch * 0.48 - ch * 0.27);
        const sc = S * (1 - rise * 0.25);
        // traînée rose
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const tr = ctx.createLinearGradient(x - sc * 60, 0, x, 0);
        tr.addColorStop(0, 'rgba(255,42,133,0)');
        tr.addColorStop(1, `rgba(255,42,133,${0.35 * (1 - rise)})`);
        ctx.fillStyle = tr;
        ctx.fillRect(x - sc * 60, y - sc * 6, sc * 56, sc * 14);
        ctx.restore();
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(sc, sc);
        r.drawCaptain(ctx, 0, 0, t < 3.6 ? -4 : -1.5, 0, false);
        ctx.restore();
        if (Math.random() < 0.6) {
          sparks.push({ x: x - sc * 15, y: y + sc * 16, vx: -2 - Math.random() * 3, vy: 1 + Math.random() * 2, life: 0, max: 30, c: Math.random() < 0.5 ? PINK : AMBER, s: 2 + Math.random() * 3 });
        }
      }

      /* impacts du titre */
      if (t >= 3.6 && !boomed1) {
        boomed1 = true;
        shake = 26;
        flash = 1;
        burst(cw / 2, ch * 0.55, 70, 9);
      }
      if (t >= 3.9 && !boomed2) {
        boomed2 = true;
        shake = 20;
        flash = 0.7;
        burst(cw / 2, ch * 0.66, 60, 8);
      }

      /* étincelles */
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life++;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.12;
        p.vx *= 0.98;
        if (p.life > p.max) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = 1 - p.life / p.max;
        ctx.fillStyle = p.c;
        ctx.fillRect(p.x, p.y, p.s, p.s);
      }
      ctx.globalAlpha = 1;

      /* titre */
      const big = Math.min(cw * 0.24, ch * 0.17);
      const slam = (start: number) => {
        const k = clamp01((t - start) / 0.18);
        return { a: k, s: 1 + (1 - ease(k)) * 2.2 };
      };
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (t >= 3.42) {
        const { a, s } = slam(3.42);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(cw / 2, ch * 0.53);
        ctx.scale(s, s);
        ctx.font = `${big}px ${FONT}`;
        ctx.lineWidth = big * 0.07;
        ctx.strokeStyle = '#000';
        ctx.strokeText('ELEVEN', 0, 0);
        ctx.fillStyle = '#fff';
        ctx.fillText('ELEVEN', 0, 0);
        ctx.restore();
      }
      if (t >= 3.72) {
        const { a, s } = slam(3.72);
        const flick = t > 4.2 && Math.random() < 0.03 ? 0.35 : 1;
        ctx.save();
        ctx.globalAlpha = a * flick;
        ctx.translate(cw / 2, ch * 0.53 + big * 0.86);
        ctx.scale(s, s);
        ctx.font = `${big * 1.15}px ${FONT}`;
        // aberration chromatique
        ctx.globalCompositeOperation = 'lighter';
        const off = big * 0.025 + (t < 4.1 ? big * 0.05 : 0);
        ctx.fillStyle = 'rgba(0,229,255,0.55)';
        ctx.fillText('RUSH', -off, 0);
        ctx.fillStyle = 'rgba(255,0,80,0.6)';
        ctx.fillText('RUSH', off, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowColor = PINK;
        ctx.shadowBlur = big * 0.35;
        ctx.fillStyle = PINK;
        ctx.fillText('RUSH', 0, 0);
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillText('RUSH', 0, -big * 0.02);
        ctx.restore();
      }
      if (t >= 4.5) {
        ctx.globalAlpha = clamp01((t - 4.5) / 0.5);
        ctx.font = `${Math.max(15, big * 0.16)}px ${FONT}`;
        ctx.fillStyle = AMBER;
        ctx.fillText(subtitle, cw / 2, ch * 0.53 + big * 1.62);
        ctx.globalAlpha = 1;
      }
      if (t >= 5.1) {
        const blink = Math.floor(t * 2.2) % 2 === 0;
        ctx.font = `${Math.max(22, big * 0.24)}px ${FONT}`;
        ctx.fillStyle = blink ? '#fff' : PINK;
        ctx.shadowColor = PINK;
        ctx.shadowBlur = 16;
        ctx.fillText('▶  APPUIE POUR JOUER', cw / 2, ch * 0.85);
        ctx.shadowBlur = 0;
      }

      /* bandes cinéma + sous-titres */
      const lb = ch * 0.11 * (1 - ease((t - 4.1) / 0.6));
      if (lb > 0.5) {
        ctx.fillStyle = '#000';
        ctx.fillRect(-30, -30, cw + 60, lb + 30);
        ctx.fillRect(-30, ch - lb, cw + 60, lb + 30);
        const cap = (txt: string, a: number, b: number) => {
          if (t < a || t > b) return;
          const n = Math.floor(clamp01((t - a) / 0.6) * txt.length);
          ctx.globalAlpha = clamp01((b - t) / 0.3);
          ctx.font = `${Math.max(16, lb * 0.32)}px ${FONT}`;
          ctx.fillStyle = '#fff';
          ctx.fillText(txt.slice(0, n) + (n < txt.length ? '▌' : ''), cw / 2, ch - lb / 2);
          ctx.globalAlpha = 1;
        };
        cap('ROANNE  ·  23H59', 1.0, 2.3);
        cap('LES RAYONS S’ALLUMENT…', 2.4, 3.5);
      }

      /* « Eleven Shop présente » sur fond noir */
      if (t < 1.6) {
        ctx.fillStyle = `rgba(0,0,0,${1 - clamp01((t - 1.0) / 0.6)})`;
        ctx.fillRect(-30, -30, cw + 60, ch + 60);
        const a = clamp01(t / 0.4) * (1 - clamp01((t - 0.95) / 0.35));
        ctx.globalAlpha = a;
        ctx.font = `${Math.max(18, Math.min(cw, ch) * 0.045)}px ${FONT}`;
        ctx.fillStyle = '#fff';
        ctx.fillText('ELEVEN SHOP', cw / 2, ch / 2 - 14);
        ctx.font = `${Math.max(12, Math.min(cw, ch) * 0.025)}px ${FONT}`;
        ctx.fillStyle = PINK;
        ctx.fillText('PRÉSENTE', cw / 2, ch / 2 + 16);
        ctx.globalAlpha = 1;
      }

      /* flash */
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flash})`;
        ctx.fillRect(-30, -30, cw + 60, ch + 60);
        flash = Math.max(0, flash - dt * 3.5);
      }
      ctx.restore();

      /* lignes CRT + vignette */
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let y = 0; y < ch; y += 3) ctx.fillRect(0, y, cw, 1);
      const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.3, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, cw, ch);

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
    // la cinématique ne redémarre pas quand on passe de « movie » à « out »
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase === 'gate']);

  return createPortal(
    <div
      className={`fixed inset-0 z-[9999] select-none bg-black transition-opacity duration-500 ${phase === 'out' ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      onPointerDown={onTap}
      role="dialog"
      aria-label="Introduction d'Eleven Rush"
    >
      {phase === 'gate' ? (
        <div className="rush-gate flex h-full w-full cursor-pointer flex-col items-center justify-center px-6 text-center">
          <p className="font-display text-sm tracking-[0.5em] text-primary">ELEVEN SHOP</p>
          <p className="rush-neon mt-3 font-display text-6xl tracking-wider text-white md:text-8xl">
            ELEVEN <span className="text-primary">RUSH</span>
          </p>
          <p className="mt-10 animate-pulse font-display text-2xl tracking-widest text-white md:text-3xl">
            ▶ APPUIE POUR ENTRER
          </p>
          <p className="mt-3 text-xs text-white/40">🔊 Monte le son</p>
        </div>
      ) : (
        <canvas ref={canvasRef} className="block h-full w-full" aria-hidden />
      )}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={finish}
        className="absolute bottom-5 right-5 rounded-full border border-white/20 bg-black/50 px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white/70 backdrop-blur hover:text-white"
      >
        Passer ▸▸
      </button>
    </div>,
    document.body
  );
}
