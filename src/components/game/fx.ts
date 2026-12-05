/**
 * Moteur de particules 3D (canvas plein écran) pour le ticket à gratter :
 * paillettes argentées au grattage, confettis et pièces d'or au résultat.
 * Projection en perspective simple : plus une particule est proche (z < 0), plus elle est grosse.
 */

type Shape = 'rect' | 'coin' | 'flake' | 'star';

interface Particle {
  x: number; // px, relatif au centre de l'écran
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  shape: Shape;
  spin: number; // angle de retournement (3D)
  spinV: number;
  rot: number; // rotation dans le plan
  rotV: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
}

const FOCAL = 700;
const CONFETTI = ['#FF2A85', '#FF6B35', '#FBBF24', '#34D399', '#60A5FA', '#FAFAFA', '#C084FC'];

export class Fx {
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private raf = 0;
  private w = 0;
  private h = 0;
  private last = 0;
  private flashUntil = 0;
  private flashColor = '255,255,255';
  private rings: { x: number; y: number; t: number; color: string }[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private start() {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min((t - this.last) / 16.67, 3);
      this.last = t;
      this.step(dt);
      if (this.particles.length || this.rings.length || t < this.flashUntil) {
        this.raf = requestAnimationFrame(loop);
      } else {
        this.raf = 0;
        this.ctx.clearRect(0, 0, this.w, this.h);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.particles = [];
  }

  /** Paillettes qui se détachent sous le doigt (coordonnées écran) */
  flakes(clientX: number, clientY: number, n = 3) {
    if (this.particles.length > 600) return;
    for (let i = 0; i < n; i++) {
      const shade = 150 + Math.floor(Math.random() * 100);
      this.particles.push({
        x: clientX - this.w / 2 + (Math.random() - 0.5) * 16,
        y: clientY - this.h / 2 + (Math.random() - 0.5) * 16,
        z: 0,
        vx: (Math.random() - 0.5) * 3,
        vy: -Math.random() * 2.5 - 0.5,
        vz: -Math.random() * 6,
        size: 2 + Math.random() * 4,
        color: `rgb(${shade},${shade},${shade + 8})`,
        shape: 'flake',
        spin: Math.random() * 6,
        spinV: 0.2 + Math.random() * 0.4,
        rot: Math.random() * 6,
        rotV: (Math.random() - 0.5) * 0.3,
        life: 0,
        maxLife: 50 + Math.random() * 40,
        gravity: 0.25,
        drag: 0.985,
      });
    }
    this.start();
  }

  /** Explosion au résultat. win = gros lot (pièces d'or + flash) */
  burst(clientX: number, clientY: number, win: boolean) {
    const cx = clientX - this.w / 2;
    const cy = clientY - this.h / 2;
    const count = win ? 260 : 110;
    for (let i = 0; i < count; i++) {
      const coin = win && i % 4 === 0;
      const star = !coin && i % 9 === 0;
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * Math.PI - Math.PI; // vers le haut surtout
      const speed = (win ? 9 : 6.5) * (0.4 + Math.random());
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 40,
        y: cy + (Math.random() - 0.5) * 20,
        z: (Math.random() - 0.5) * 200,
        vx: Math.cos(a) * speed,
        vy: Math.sin(up) * speed * 1.3 - 4,
        vz: (Math.random() - 0.8) * 14,
        size: coin ? 16 + Math.random() * 8 : star ? 10 + Math.random() * 6 : 6 + Math.random() * 6,
        color: coin ? '#FBBF24' : CONFETTI[i % CONFETTI.length],
        shape: coin ? 'coin' : star ? 'star' : 'rect',
        spin: Math.random() * 6,
        spinV: 0.08 + Math.random() * 0.25,
        rot: Math.random() * 6,
        rotV: (Math.random() - 0.5) * 0.2,
        life: 0,
        maxLife: 150 + Math.random() * 90,
        gravity: coin ? 0.32 : 0.2,
        drag: coin ? 0.99 : 0.975,
      });
    }
    this.rings.push({ x: clientX, y: clientY, t: 0, color: win ? '255,42,133' : '251,191,36' });
    if (win) {
      this.rings.push({ x: clientX, y: clientY, t: -10, color: '251,191,36' });
      this.flashColor = '255,240,200';
      this.flashUntil = performance.now() + 380;
    }
    this.start();
  }

  private step(dt: number) {
    const { ctx } = this;
    ctx.clearRect(0, 0, this.w, this.h);

    // flash
    const now = performance.now();
    if (now < this.flashUntil) {
      ctx.fillStyle = `rgba(${this.flashColor},${((this.flashUntil - now) / 380) * 0.55})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // ondes de choc
    this.rings = this.rings.filter((r) => {
      r.t += dt;
      if (r.t < 0) return true;
      const p = r.t / 45;
      if (p >= 1) return false;
      ctx.strokeStyle = `rgba(${r.color},${(1 - p) * 0.8})`;
      ctx.lineWidth = 10 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 30 + p * Math.max(this.w, this.h) * 0.6, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    });

    // particules (les plus lointaines d'abord)
    this.particles.sort((a, b) => b.z - a.z);
    const cx = this.w / 2;
    const cy = this.h / 2;
    this.particles = this.particles.filter((p) => {
      p.life += dt;
      if (p.life > p.maxLife) return false;
      p.vx *= p.drag ** dt;
      p.vy = p.vy * p.drag ** dt + p.gravity * dt;
      p.vz *= p.drag ** dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.spin += p.spinV * dt;
      p.rot += p.rotV * dt;
      if (p.z < -FOCAL + 50) return false;

      const s = FOCAL / (FOCAL + p.z);
      const sx = cx + p.x * s;
      const sy = cy + p.y * s;
      if (sy > this.h + 60) return false;
      const fade = Math.min(1, (p.maxLife - p.life) / 30);
      const size = p.size * s;
      const flip = Math.cos(p.spin); // retournement 3D
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(sx, sy);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.08, Math.abs(flip)));

      if (p.shape === 'coin') {
        const g = ctx.createLinearGradient(-size, -size, size, size);
        const bright = flip > 0;
        g.addColorStop(0, bright ? '#FFF3B0' : '#B7791F');
        g.addColorStop(0.5, '#FBBF24');
        g.addColorStop(1, bright ? '#B7791F' : '#7C4A03');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(124,74,3,0.8)';
        ctx.lineWidth = Math.max(1, size / 12);
        ctx.stroke();
        ctx.fillStyle = 'rgba(124,74,3,0.85)';
        ctx.font = `bold ${size * 0.62}px Inter, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('€', 0, size * 0.04);
      } else if (p.shape === 'star') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? size * 0.22 : size / 2;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'flake') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-size / 2, -size / 3, size, (size * 2) / 3);
        if (flip > 0.6) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.fillRect(-size / 4, -size / 4, size / 2, size / 3);
        }
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(-size / 2, -size / 4, size, size / 2);
        if (flip > 0.7) {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(-size / 2, -size / 4, size, size / 6);
        }
      }
      ctx.restore();
      return true;
    });
  }
}
