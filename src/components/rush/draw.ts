/**
 * Eleven Rush — dessin du jeu sur canvas (décor de Roanne la nuit, Capitaine Onze,
 * rayons néon, fruits du dragon). Purement visuel : n'influence jamais le score.
 */
import { GROUND, H, PIPE_W, PLAYER_R, PLAYER_X, W, type State } from '@/lib/rush/engine';

const PINK = '#FF2A85';
const ORANGE = '#FF6B35';
const AMBER = '#FBBF24';

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number };
type Popup = { x: number; y: number; text: string; life: number; color: string };

/** Petit générateur pour le décor (fixe, pour que le décor soit identique à chaque partie) */
function decoRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Building = { x: number; w: number; h: number; windows: [number, number, boolean][]; roof: number };

function makeSkyline(seed: number, count: number, minH: number, maxH: number, span: number): Building[] {
  const r = decoRand(seed);
  const out: Building[] = [];
  let x = 0;
  for (let i = 0; i < count && x < span; i++) {
    const w = 34 + r() * 60;
    const h = minH + r() * (maxH - minH);
    const windows: [number, number, boolean][] = [];
    for (let wy = 10; wy < h - 14; wy += 16) {
      for (let wx = 7; wx < w - 10; wx += 13) {
        if (r() < 0.55) windows.push([wx, wy, r() < 0.3]);
      }
    }
    out.push({ x, w, h, windows, roof: Math.floor(r() * 3) });
    x += w + 2 + r() * 10;
  }
  return out;
}

const STARS = (() => {
  const r = decoRand(42);
  return Array.from({ length: 70 }, () => ({ x: r() * W, y: r() * (GROUND - 220), s: r() * 1.6 + 0.4, p: r() * 6.28 }));
})();
const FAR_SPAN = 900;
const NEAR_SPAN = 1100;
const FAR = makeSkyline(7, 40, 70, 170, FAR_SPAN);
const NEAR = makeSkyline(19, 40, 50, 120, NEAR_SPAN);

export class Renderer {
  dist = 0;
  t = 0;
  shake = 0;
  flash = 0;
  lastFlap = -100;
  particles: Particle[] = [];
  popups: Popup[] = [];

  reset() {
    this.dist = 0;
    this.shake = 0;
    this.flash = 0;
    this.lastFlap = -100;
    this.particles = [];
    this.popups = [];
  }

  /** À appeler après chaque pas de simulation */
  afterStep(s: State, speed: number) {
    if (s.started && !s.dead) this.dist += speed;
    for (const e of s.events) {
      if (e === 'flap') {
        this.lastFlap = this.t;
        this.burst(PLAYER_X - 16, s.y + 14, 6, [PINK, AMBER], 2.2, Math.PI / 2, 0.9);
      } else if (e === 'fruit') {
        this.burst(PLAYER_X + 10, s.y, 16, [PINK, '#ff7ab8', '#34d399'], 4, 0, Math.PI * 2);
        this.popups.push({ x: PLAYER_X + 20, y: s.y - 20, text: `+${3 * Math.min(3, 1 + Math.floor(s.combo / 3))}`, life: 50, color: PINK });
      } else if (e === 'gold') {
        this.burst(PLAYER_X + 10, s.y, 34, [AMBER, '#fff3b0', PINK], 6, 0, Math.PI * 2);
        this.popups.push({ x: PLAYER_X + 20, y: s.y - 24, text: 'SUPER ONZE !', life: 70, color: AMBER });
        this.flash = 10;
      } else if (e === 'hit') {
        this.shake = 18;
        this.flash = 8;
        this.burst(PLAYER_X, s.y, 26, ['#fff', ORANGE, PINK], 5, 0, Math.PI * 2);
      }
    }
  }

  private burst(x: number, y: number, n: number, colors: string[], power: number, dir: number, spread: number) {
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - 0.5) * spread;
      const v = power * (0.4 + Math.random());
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v - (spread < 2 ? 1.5 : 0),
        vy: Math.sin(a) * v,
        life: 0,
        max: 24 + Math.random() * 22,
        color: colors[i % colors.length],
        size: 1.5 + Math.random() * 3,
      });
    }
  }

  draw(ctx: CanvasRenderingContext2D, s: State, opts: { best: number; ghost?: boolean }) {
    this.t++;
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.86;
      if (this.shake < 0.5) this.shake = 0;
    }
    this.drawSky(ctx);
    for (const p of s.pipes) this.drawShelf(ctx, p.x, p.gapY, p.gap, s.pipesPassed);
    for (const p of s.pipes) {
      if (p.fruit !== 'none' && !p.fruitTaken) this.drawFruit(ctx, p.x + PIPE_W / 2, p.fruitY, p.fruit === 'gold');
    }
    this.drawGround(ctx);
    this.drawParticles(ctx);
    const bob = s.started ? 0 : Math.sin(this.t / 14) * 7;
    this.drawCaptain(ctx, PLAYER_X, s.y + bob, s.started ? s.vy : -1, s.invincible, s.dead);
    this.drawPopups(ctx);
    this.drawHud(ctx, s, opts.best);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash / 30})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      this.flash--;
    }
    ctx.restore();
  }

  /* ── Décor ── */
  private drawSky(ctx: CanvasRenderingContext2D) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, '#07040d');
    g.addColorStop(0.55, '#1a0820');
    g.addColorStop(1, '#3a0d2a');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, W + 40, GROUND + 20);

    for (const st of STARS) {
      const x = (((st.x - this.dist * 0.03) % W) + W) % W;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(this.t / 40 + st.p);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, st.y, st.s, st.s);
    }
    ctx.globalAlpha = 1;

    // lune
    const mx = 318 - ((this.dist * 0.02) % (W + 200));
    const moonX = mx < -60 ? mx + W + 200 : mx;
    ctx.save();
    ctx.shadowColor = AMBER;
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#ffe7a3';
    ctx.beginPath();
    ctx.arc(moonX, 96, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(200,160,90,0.35)';
    ctx.beginPath();
    ctx.arc(moonX - 9, 88, 6, 0, Math.PI * 2);
    ctx.arc(moonX + 10, 104, 4, 0, Math.PI * 2);
    ctx.fill();

    // halo rose de la ville
    const halo = ctx.createLinearGradient(0, GROUND - 260, 0, GROUND);
    halo.addColorStop(0, 'rgba(255,42,133,0)');
    halo.addColorStop(1, 'rgba(255,42,133,0.22)');
    ctx.fillStyle = halo;
    ctx.fillRect(-20, GROUND - 260, W + 40, 260);

    this.drawSkyline(ctx, FAR, FAR_SPAN, 0.12, '#1b0b22', 'rgba(251,191,36,0.35)');
    this.drawSkyline(ctx, NEAR, NEAR_SPAN, 0.35, '#0d0710', 'rgba(255,200,120,0.75)');
  }

  private drawSkyline(ctx: CanvasRenderingContext2D, list: Building[], span: number, factor: number, color: string, lit: string) {
    const off = (this.dist * factor) % span;
    for (let rep = 0; rep < 2; rep++) {
      for (const b of list) {
        const x = b.x - off + rep * span;
        if (x > W + 10 || x + b.w < -10) continue;
        const top = GROUND - b.h;
        ctx.fillStyle = color;
        ctx.fillRect(x, top, b.w, b.h);
        if (b.roof === 1) {
          ctx.beginPath();
          ctx.moveTo(x - 2, top);
          ctx.lineTo(x + b.w / 2, top - 18);
          ctx.lineTo(x + b.w + 2, top);
          ctx.fill();
        } else if (b.roof === 2) {
          ctx.fillRect(x + b.w * 0.65, top - 14, 6, 14); // cheminée
        }
        for (const [wx, wy, on] of b.windows) {
          ctx.fillStyle = on ? lit : 'rgba(255,255,255,0.04)';
          ctx.fillRect(x + wx, top + wy, 5, 7);
        }
      }
    }
  }

  private drawGround(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(-20, GROUND, W + 40, H - GROUND + 20);
    ctx.save();
    ctx.shadowColor = PINK;
    ctx.shadowBlur = 14;
    ctx.fillStyle = PINK;
    ctx.fillRect(-20, GROUND, W + 40, 3);
    ctx.restore();
    // marquage de la route
    ctx.fillStyle = 'rgba(251,191,36,0.6)';
    const off = this.dist % 60;
    for (let x = -off; x < W + 20; x += 60) ctx.fillRect(x, GROUND + 34, 30, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(-20, GROUND + 3, W + 40, 18);
  }

  /** Rayons « néon » remplis de canettes (haut et bas) */
  private drawShelf(ctx: CanvasRenderingContext2D, x: number, gapY: number, gap: number, level: number) {
    const top = gapY - gap / 2;
    const bottom = gapY + gap / 2;
    const hue = level >= 30 ? AMBER : level >= 15 ? ORANGE : PINK;
    const part = (y0: number, y1: number, capAtBottom: boolean) => {
      if (y1 - y0 <= 0) return;
      ctx.fillStyle = '#121016';
      ctx.fillRect(x, y0, PIPE_W, y1 - y0);
      // canettes sur les étagères
      const capY = capAtBottom ? y1 : y0;
      for (let sy = capAtBottom ? y1 - 34 : y0 + 14; capAtBottom ? sy > y0 : sy < y1 - 10; sy += capAtBottom ? -30 : 30) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x + 4, sy + 22, PIPE_W - 8, 3);
        for (let cx = 0; cx < 4; cx++) {
          const colors = [PINK, '#34d399', AMBER, '#60a5fa'];
          ctx.fillStyle = colors[(cx + Math.floor(sy / 30)) % 4];
          ctx.globalAlpha = 0.85;
          ctx.fillRect(x + 8 + cx * 15, sy + 6, 10, 16);
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fillRect(x + 9 + cx * 15, sy + 7, 2, 12);
        }
      }
      // contours néon
      ctx.save();
      ctx.shadowColor = hue;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = hue;
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, y0 - 2, PIPE_W - 3, y1 - y0 + 4);
      // embout
      ctx.fillStyle = hue;
      ctx.fillRect(x - 6, capAtBottom ? capY - 14 : capY, PIPE_W + 12, 14);
      ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x - 6, capAtBottom ? capY - 5 : capY + 9, PIPE_W + 12, 5);
    };
    part(-20, top, true);
    part(bottom, GROUND, false);
  }

  private drawFruit(ctx: CanvasRenderingContext2D, x: number, y: number, gold: boolean) {
    const bob = Math.sin(this.t / 10 + x / 30) * 2.5;
    y += bob;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(this.t / 20 + x) * 0.15);
    ctx.shadowColor = gold ? AMBER : PINK;
    ctx.shadowBlur = gold ? 26 : 14;
    const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, 16);
    g.addColorStop(0, gold ? '#fff3b0' : '#ff8cc4');
    g.addColorStop(1, gold ? '#d99a06' : '#d1146a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // écailles
    ctx.fillStyle = gold ? '#fde68a' : '#34d399';
    const leaf = (a: number, len: number) => {
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-3, -11);
      ctx.quadraticCurveTo(0, -11 - len, 4, -11 - len * 0.6);
      ctx.quadraticCurveTo(3, -12, 3, -10);
      ctx.fill();
      ctx.restore();
    };
    leaf(0, 9);
    leaf(-0.9, 7);
    leaf(0.9, 7);
    leaf(-2.2, 6);
    leaf(2.2, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-4, -6, 3, 4.5, -0.4, 0, Math.PI * 2);
    ctx.fill();
    if (gold) {
      ctx.strokeStyle = 'rgba(255,243,176,0.9)';
      ctx.lineWidth = 1.5;
      const r = 22 + Math.sin(this.t / 6) * 3;
      for (let i = 0; i < 4; i++) {
        const a = this.t / 25 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r - 5), Math.sin(a) * (r - 5));
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Capitaine Onze : tricorne « E. », cheveux en pointes, écharpe rose, jetpack canettes */
  drawCaptain(ctx: CanvasRenderingContext2D, x: number, y: number, vy: number, invincible: number, dead: boolean) {
    const angle = dead ? 1.2 : Math.max(-0.45, Math.min(0.9, vy * 0.07));
    const sinceFlap = this.t - this.lastFlap;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (invincible > 0) {
      ctx.save();
      ctx.shadowColor = AMBER;
      ctx.shadowBlur = 30;
      ctx.strokeStyle = `rgba(251,191,36,${invincible < 60 && Math.floor(invincible / 6) % 2 ? 0.2 : 0.8})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_R + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // flammes du jetpack
    if (!dead) {
      const len = 10 + (sinceFlap < 12 ? 18 - sinceFlap : 4) + Math.random() * 5;
      for (const fx of [-17, -9]) {
        const fg = ctx.createLinearGradient(0, 12, 0, 12 + len);
        fg.addColorStop(0, '#fff3b0');
        fg.addColorStop(0.4, PINK);
        fg.addColorStop(1, 'rgba(255,42,133,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(fx - 4, 12);
        ctx.quadraticCurveTo(fx, 12 + len * 1.3, fx + 4, 12);
        ctx.fill();
      }
    }
    // canettes du jetpack
    for (const cx of [-21, -13]) {
      const cg = ctx.createLinearGradient(cx, 0, cx + 8, 0);
      cg.addColorStop(0, '#6b7280');
      cg.addColorStop(0.4, '#f4f5f7');
      cg.addColorStop(1, '#4b5563');
      ctx.fillStyle = cg;
      roundRect(ctx, cx, -8, 8, 21, 3);
      ctx.fill();
      ctx.fillStyle = PINK;
      ctx.fillRect(cx, -1, 8, 6);
    }

    // écharpe qui flotte
    const wave = Math.sin(this.t / 4) * 3;
    ctx.fillStyle = PINK;
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.quadraticCurveTo(-20, 2 + wave, -32, 6 + wave * 1.5);
    ctx.lineTo(-30, 12 + wave);
    ctx.quadraticCurveTo(-18, 10, -6, 10);
    ctx.fill();

    // corps (blouson orange)
    ctx.fillStyle = ORANGE;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    roundRect(ctx, -9, 4, 18, 13, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PINK;
    ctx.fillRect(-8, 3, 16, 4);

    // tête
    ctx.fillStyle = '#ffd5b0';
    ctx.beginPath();
    ctx.arc(2, -6, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // cheveux en pointes (dépassent derrière le chapeau)
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.lineTo(-17, -10);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-15, -16);
    ctx.lineTo(-6, -14);
    ctx.lineTo(-4, -12);
    ctx.closePath();
    ctx.fill();
    // yeux
    if (dead) {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.6;
      for (const ex of [1, 9]) {
        ctx.beginPath();
        ctx.moveTo(ex - 2.5, -9);
        ctx.lineTo(ex + 2.5, -4);
        ctx.moveTo(ex + 2.5, -9);
        ctx.lineTo(ex - 2.5, -4);
        ctx.stroke();
      }
    } else {
      for (const ex of [1, 9]) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(ex, -6.5, 3, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(ex + 1, -6, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // grand sourire
    ctx.fillStyle = '#7a1033';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(6, dead ? 1 : 6, 12, -1);
    ctx.quadraticCurveTo(6, 1.5, 0, 0);
    ctx.fill();
    // joue
    ctx.fillStyle = 'rgba(255,42,133,0.35)';
    ctx.beginPath();
    ctx.ellipse(12, -2, 2.5, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // tricorne noir + emblème E.
    ctx.fillStyle = '#121214';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.quadraticCurveTo(2, -20, 18, -14);
    ctx.quadraticCurveTo(14, -18, 12, -26);
    ctx.quadraticCurveTo(2, -31, -8, -26);
    ctx.quadraticCurveTo(-10, -18, -14, -14);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.shadowColor = PINK;
    ctx.shadowBlur = 8;
    ctx.strokeStyle = PINK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-13, -15);
    ctx.quadraticCurveTo(2, -20.5, 17, -15);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('E', 1, -18.5);
    ctx.fillStyle = PINK;
    ctx.beginPath();
    ctx.arc(5.5, -20, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const p of this.particles) {
      p.life++;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      ctx.globalAlpha = 1 - p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  private drawPopups(ctx: CanvasRenderingContext2D) {
    this.popups = this.popups.filter((p) => p.life > 0);
    ctx.textAlign = 'center';
    for (const p of this.popups) {
      p.life--;
      p.y -= 0.7;
      ctx.globalAlpha = Math.min(1, p.life / 20);
      ctx.font = '28px "Bebas Neue", Impact, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#000';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawHud(ctx: CanvasRenderingContext2D, s: State, best: number) {
    if (!s.started) return;
    ctx.textAlign = 'center';
    ctx.font = '64px "Bebas Neue", Impact, sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#000';
    ctx.strokeText(String(s.score), W / 2, 84);
    ctx.fillStyle = '#fff';
    ctx.fillText(String(s.score), W / 2, 84);
    const mult = Math.min(3, 1 + Math.floor(s.combo / 3));
    ctx.font = '20px "Bebas Neue", Impact, sans-serif';
    if (mult > 1) {
      ctx.fillStyle = mult === 3 ? AMBER : PINK;
      ctx.fillText(`COMBO ×${mult}`, W / 2, 110);
    }
    if (best > 0) {
      ctx.textAlign = 'right';
      ctx.fillStyle = s.score > best ? AMBER : 'rgba(255,255,255,0.6)';
      ctx.fillText(s.score > best ? 'NOUVEAU RECORD !' : `RECORD ${best}`, W - 14, 30);
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ── Sons (WebAudio, aucun fichier à charger) ── */
export class Sfx {
  private ac: AudioContext | null = null;
  muted = false;

  private ctx() {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ac) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ac = new AC();
    }
    if (this.ac.state === 'suspended') void this.ac.resume();
    return this.ac;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slide?: number) {
    const ac = this.ctx();
    if (!ac) return;
    const t0 = ac.currentTime + delay;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ac.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  unlock() {
    this.ctx();
  }
  flap() {
    this.tone(380, 0.09, 'triangle', 0.08, 0, 640);
  }
  pass() {
    this.tone(880, 0.05, 'square', 0.025);
  }
  fruit() {
    this.tone(660, 0.08, 'sine', 0.12);
    this.tone(990, 0.12, 'sine', 0.12, 0.07);
  }
  gold() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, i * 0.06));
  }
  hit() {
    this.tone(220, 0.35, 'sawtooth', 0.12, 0, 55);
  }
  record() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.1, i * 0.1));
  }
}
