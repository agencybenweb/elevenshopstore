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

  /**
   * Capitaine Onze : bonnet de Père Noël, cheveux en pointes, écharpe rose,
   * blouson orange, baskets, jetpack de deux canettes. Dessin vectoriel ombré,
   * cadré dans le cercle de collision (≈ 17 px de rayon).
   */
  drawCaptain(ctx: CanvasRenderingContext2D, x: number, y: number, vy: number, invincible: number, dead: boolean) {
    const angle = dead ? 1.2 : Math.max(-0.45, Math.min(0.9, vy * 0.07));
    const sinceFlap = this.t - this.lastFlap;
    const flapping = !dead && sinceFlap < 10;
    const INK = '#1b0d14';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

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

    /* ── flammes du jetpack ── */
    if (!dead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const base = 9 + (sinceFlap < 12 ? 16 - sinceFlap : 3);
      for (const fx of [-19, -10]) {
        const len = base + Math.random() * 5;
        const fg = ctx.createLinearGradient(0, 15, 0, 15 + len);
        fg.addColorStop(0, 'rgba(255,243,176,0.95)');
        fg.addColorStop(0.35, 'rgba(255,42,133,0.85)');
        fg.addColorStop(1, 'rgba(255,42,133,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(fx - 3.6, 15);
        ctx.bezierCurveTo(fx - 3, 15 + len * 0.6, fx - 0.6, 15 + len, fx, 15 + len * 1.15);
        ctx.bezierCurveTo(fx + 0.6, 15 + len, fx + 3, 15 + len * 0.6, fx + 3.6, 15);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.ellipse(fx, 17 + len * 0.12, 1.4, 2 + len * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    /* ── écharpe : deux pans qui flottent derrière ── */
    const wave = Math.sin(this.t / 4);
    const wave2 = Math.sin(this.t / 4 + 1.3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    for (const [dy, w, len, ph] of [
      [0, 5, 26, wave],
      [4, 4, 20, wave2],
    ] as const) {
      const sg = ctx.createLinearGradient(-4, 0, -4 - len, 0);
      sg.addColorStop(0, '#ff4f9a');
      sg.addColorStop(1, '#c8125e');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(-3, 2 + dy);
      ctx.bezierCurveTo(-10, 1 + dy + ph * 2, -len * 0.7, 2 + dy - ph * 3, -len - 4, 3 + dy + ph * 3);
      ctx.lineTo(-len - 1, 3 + dy + w + ph * 2.4);
      ctx.bezierCurveTo(-len * 0.7, 3 + dy + w - ph * 2, -10, 3 + dy + w + ph, -3, 2 + dy + w);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    /* ── jetpack : sangle + deux canettes ── */
    for (const cx of [-23, -14]) {
      // buse
      ctx.fillStyle = '#3f3f46';
      ctx.beginPath();
      ctx.moveTo(cx + 1.5, 12);
      ctx.lineTo(cx + 6.5, 12);
      ctx.lineTo(cx + 7.5, 15.5);
      ctx.lineTo(cx + 0.5, 15.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // corps de la canette
      const cg = ctx.createLinearGradient(cx, 0, cx + 8, 0);
      cg.addColorStop(0, '#5b6270');
      cg.addColorStop(0.35, '#f8f9fb');
      cg.addColorStop(0.6, '#c3c8d0');
      cg.addColorStop(1, '#4b5260');
      ctx.fillStyle = cg;
      roundRect(ctx, cx, -9, 8, 22, 3);
      ctx.fill();
      // bande rose avec mini « E »
      const bg = ctx.createLinearGradient(cx, 0, cx + 8, 0);
      bg.addColorStop(0, '#b80f57');
      bg.addColorStop(0.4, '#ff5aa2');
      bg.addColorStop(1, '#a50d4e');
      ctx.fillStyle = bg;
      ctx.fillRect(cx, -2, 8, 7);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 5.5px Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('E', cx + 4, 3.4);
      // couvercle
      ctx.fillStyle = '#d4d8de';
      ctx.beginPath();
      ctx.ellipse(cx + 4, -9, 3.6, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      roundRect(ctx, cx, -9, 8, 22, 3);
      ctx.stroke();
    }
    // sangle
    ctx.fillStyle = '#27272a';
    roundRect(ctx, -16, 4, 10, 3, 1.5);
    ctx.fill();

    /* ── jambes + baskets (pédalent en l'air) ── */
    const kick = dead ? 0 : Math.sin(this.t / 5) * 2.2 + (flapping ? -2 : 0);
    for (const [lx, off] of [
      [-4, kick],
      [3, -kick],
    ] as const) {
      ctx.fillStyle = '#23243a';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      roundRect(ctx, lx - 2.5, 14, 5, 6 + off * 0.3, 2);
      ctx.fill();
      ctx.stroke();
      // basket
      const sx = lx + off * 0.5;
      const sy = 20 + off * 0.3;
      ctx.fillStyle = '#fafafa';
      ctx.beginPath();
      ctx.moveTo(sx - 3.5, sy);
      ctx.quadraticCurveTo(sx - 3.5, sy - 3, sx, sy - 3);
      ctx.quadraticCurveTo(sx + 5.5, sy - 2.5, sx + 6, sy + 0.5);
      ctx.lineTo(sx + 6, sy + 1.5);
      ctx.lineTo(sx - 3.5, sy + 1.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PINK;
      ctx.fillRect(sx - 3.2, sy + 0.2, 9, 1.4);
    }

    /* ── corps : blouson orange ── */
    const jg = ctx.createLinearGradient(-9, 2, 9, 18);
    jg.addColorStop(0, '#ff9a62');
    jg.addColorStop(0.55, ORANGE);
    jg.addColorStop(1, '#d9481a');
    ctx.fillStyle = jg;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8, 4);
    ctx.quadraticCurveTo(-10, 12, -8, 16);
    ctx.quadraticCurveTo(1, 18, 10, 16);
    ctx.quadraticCurveTo(12, 10, 9, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // fermeture éclair + bas du blouson
    ctx.strokeStyle = 'rgba(27,13,20,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, 6);
    ctx.lineTo(4.5, 16.5);
    ctx.stroke();
    ctx.fillStyle = '#b53a12';
    ctx.fillRect(-8, 14.5, 18, 2);
    // reflet
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(-3.5, 8, 2, 3.5, 0.2, 0, Math.PI * 2);
    ctx.fill();

    /* ── bras : poing levé quand il décolle ── */
    const armUp = flapping ? -1 : dead ? 0.6 : 0;
    ctx.save();
    ctx.translate(6, 7);
    ctx.rotate(-0.4 + armUp * 0.9 + (dead ? 0 : Math.sin(this.t / 9) * 0.08));
    ctx.fillStyle = '#ee5f2b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    roundRect(ctx, -2.5, -2.5, 10, 5, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd2ad';
    ctx.beginPath();
    ctx.arc(9.5, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    /* ── écharpe autour du cou ── */
    const ng = ctx.createLinearGradient(0, 1, 0, 7);
    ng.addColorStop(0, '#ff5aa2');
    ng.addColorStop(1, '#c8125e');
    ctx.fillStyle = ng;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    roundRect(ctx, -8, 1.5, 18, 5, 2.5);
    ctx.fill();
    ctx.stroke();

    /* ── tête ── */
    const hx = 2;
    const hy = -7;
    // cheveux arrière (pointes)
    ctx.fillStyle = '#16161c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6, -2);
    ctx.lineTo(-15, -4);
    ctx.lineTo(-10, -8);
    ctx.lineTo(-18, -12);
    ctx.lineTo(-9, -13);
    ctx.lineTo(-14, -19);
    ctx.lineTo(-4, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // visage
    const sk = ctx.createRadialGradient(hx + 3, hy - 3, 2, hx, hy, 13);
    sk.addColorStop(0, '#ffe3c8');
    sk.addColorStop(0.7, '#ffcfa6');
    sk.addColorStop(1, '#efab7f');
    ctx.fillStyle = sk;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 12, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // oreille
    ctx.fillStyle = '#f6b98d';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(-8.5, -5, 2.6, 3.2, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // mèche avant sous le chapeau
    ctx.fillStyle = '#16161c';
    ctx.beginPath();
    ctx.moveTo(-7, -13);
    ctx.lineTo(12, -14);
    ctx.lineTo(9, -10.5);
    ctx.lineTo(6, -12);
    ctx.lineTo(3, -9.5);
    ctx.lineTo(0, -12);
    ctx.lineTo(-4, -9);
    ctx.closePath();
    ctx.fill();

    /* ── visage ── */
    if (dead) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.7;
      for (const ex of [2.5, 10]) {
        ctx.beginPath();
        ctx.moveTo(ex - 2.3, -8.6);
        ctx.lineTo(ex + 2.3, -4.2);
        ctx.moveTo(ex + 2.3, -8.6);
        ctx.lineTo(ex - 2.3, -4.2);
        ctx.stroke();
      }
      // bouche « oh »
      ctx.fillStyle = '#5c0b28';
      ctx.beginPath();
      ctx.ellipse(8, 0.5, 2.2, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const look = Math.max(-1, Math.min(1, vy * 0.15));
      for (const ex of [2.5, 10]) {
        // blanc de l'œil
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(ex, -6.5, 3.1, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // iris rose + pupille
        const ig = ctx.createRadialGradient(ex + 1, -6 + look, 0.3, ex + 1, -6 + look, 2.5);
        ig.addColorStop(0, '#ff7ab8');
        ig.addColorStop(1, '#a3104d');
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(ex + 1, -6 + look, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#120a0e';
        ctx.beginPath();
        ctx.arc(ex + 1.2, -6 + look, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex + 0.2, -7.3 + look, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // sourcils déterminés
      ctx.strokeStyle = '#16161c';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -11.2);
      ctx.lineTo(4.5, -10.4);
      ctx.moveTo(8, -10.4);
      ctx.lineTo(12.5, -11.4);
      ctx.stroke();
      // grand sourire avec dents
      ctx.fillStyle = '#6b0f31';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(2.5, -0.5);
      ctx.quadraticCurveTo(8, 0, 13, -1.8);
      ctx.quadraticCurveTo(10.5, 5, 5.5, 3.6);
      ctx.quadraticCurveTo(3, 2.5, 2.5, -0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(3.2, -0.3);
      ctx.quadraticCurveTo(8, 0.2, 12.4, -1.4);
      ctx.lineTo(12, 0.2);
      ctx.quadraticCurveTo(8, 1.6, 3.6, 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff6aa6';
      ctx.beginPath();
      ctx.ellipse(8.2, 3, 2.2, 1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // joues
    ctx.fillStyle = 'rgba(255,42,133,0.28)';
    for (const cx of [-1.5, 13]) {
      ctx.beginPath();
      ctx.ellipse(cx, -1.5, 2.4, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    /* ── bonnet de Père Noël : pointe qui retombe en arrière, pompon, bordure blanche ── */
    const sway = dead ? 0 : Math.sin(this.t / 10) * 1.2;
    const tipX = -11 + sway;
    const tipY = -22 + sway * 0.4;
    const rg = ctx.createLinearGradient(-6, -28, 8, -14);
    rg.addColorStop(0, '#ff4d4d');
    rg.addColorStop(0.6, '#d9142b');
    rg.addColorStop(1, '#9e0c1f');
    ctx.fillStyle = rg;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8, -15);
    ctx.bezierCurveTo(-7, -23, -1, -27.5, 5, -26);
    ctx.bezierCurveTo(1, -26, -6, -25, tipX, tipY);
    ctx.lineTo(tipX + 2.5, tipY + 2.5);
    ctx.bezierCurveTo(-4, -22.5, 3, -24, 7, -22);
    ctx.bezierCurveTo(10, -20, 12, -17.5, 12.5, -15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // pli / reflet
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-3, -21);
    ctx.quadraticCurveTo(1, -24.5, 5, -24.5);
    ctx.stroke();
    // bordure en fourrure
    const fg2 = ctx.createLinearGradient(0, -19, 0, -12);
    fg2.addColorStop(0, '#ffffff');
    fg2.addColorStop(1, '#dfe3ea');
    ctx.fillStyle = fg2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-10, -17);
    ctx.quadraticCurveTo(2, -20.5, 14, -17.2);
    ctx.quadraticCurveTo(15.5, -14.5, 14, -12.2);
    ctx.quadraticCurveTo(2, -15.6, -10, -12);
    ctx.quadraticCurveTo(-11.5, -14.5, -10, -17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // petites touffes de fourrure
    ctx.fillStyle = 'rgba(190,198,210,0.7)';
    for (const fx of [-6, -1, 4, 9]) {
      ctx.beginPath();
      ctx.arc(fx, -14.8, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    // pompon
    const pg = ctx.createRadialGradient(tipX - 0.8, tipY - 0.8, 0.4, tipX, tipY, 3.6);
    pg.addColorStop(0, '#ffffff');
    pg.addColorStop(1, '#d6dbe3');
    ctx.fillStyle = pg;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(tipX, tipY + 0.5, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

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

  /* ── Sons de la cinématique d'intro ── */
  private noise(dur: number, from: number, to: number, vol: number, delay = 0) {
    const ac = this.ctx();
    if (!ac) return;
    const t0 = ac.currentTime + delay;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, t0);
    f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(ac.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }
  /** Nappe grave d'ambiance (début de la cinématique) */
  ambience() {
    this.tone(55, 2.6, 'sine', 0.18, 0, 52);
    this.tone(82.4, 2.6, 'triangle', 0.05, 0.2);
    this.tone(110, 2.2, 'sine', 0.04, 0.6);
  }
  /** Le Capitaine passe en trombe */
  whoosh(delay = 0) {
    this.noise(0.9, 300, 2600, 0.35, delay);
    this.tone(160, 0.8, 'sawtooth', 0.04, delay, 520);
  }
  /** Impact du titre */
  boom(delay = 0) {
    this.tone(150, 0.7, 'sine', 0.45, delay, 38);
    this.tone(75, 0.4, 'square', 0.08, delay, 40);
    this.noise(0.35, 4000, 200, 0.25, delay);
  }
  /** Petit jingle « prêt à jouer » */
  ready() {
    [523, 784, 1046].forEach((f, i) => this.tone(f, 0.16, 'square', 0.05, i * 0.08));
  }
}
