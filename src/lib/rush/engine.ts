/**
 * ══════════════════════════════════════════════
 *  ELEVEN RUSH — moteur du jeu (déterministe)
 * ══════════════════════════════════════════════
 *
 * Le même code tourne dans le navigateur (pour jouer) et sur le serveur (pour vérifier
 * un score) : à partir de la graine fournie par le serveur et de la liste des images
 * où le joueur a tapé, la simulation donne toujours exactement le même résultat.
 * Pas de Math.random, pas de temps réel : uniquement des pas fixes de 1/60 s.
 */

export const W = 400; // largeur logique
export const H = 700; // hauteur logique
export const GROUND = H - 70;
export const PLAYER_X = 110;
export const PLAYER_R = 17;
export const PIPE_W = 72;
export const PIPE_SPACING = 230;
export const MAX_FRAMES = 60 * 60 * 15; // 15 min max par partie

const GRAVITY = 0.42;
const FLAP = -7.6;
const MAX_FALL = 11;

export interface Pipe {
  x: number;
  gapY: number; // centre du passage
  gap: number; // hauteur du passage
  passed: boolean;
  fruit: 'none' | 'pink' | 'gold';
  fruitY: number;
  fruitTaken: boolean;
}

export interface State {
  frame: number;
  y: number;
  vy: number;
  score: number;
  pipesPassed: number;
  fruits: number;
  combo: number;
  invincible: number; // images restantes
  pipes: Pipe[];
  nextPipeX: number;
  dead: boolean;
  started: boolean;
  rng: number; // état du générateur pseudo-aléatoire
  /** événements de la dernière image (sons / effets côté client) */
  events: ('flap' | 'pass' | 'fruit' | 'gold' | 'hit')[];
}

/** Générateur pseudo-aléatoire mulberry32 (identique partout) */
function nextRand(s: State): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function speedAt(pipesPassed: number): number {
  return Math.min(5.2, 2.7 + pipesPassed * 0.045);
}

function gapFor(pipesPassed: number): number {
  return Math.max(148, 205 - pipesPassed * 1.4);
}

export function multiplier(combo: number): number {
  return Math.min(3, 1 + Math.floor(combo / 3));
}

function spawnPipe(s: State) {
  const gap = gapFor(s.pipesPassed);
  const margin = 70;
  const gapY = margin + gap / 2 + nextRand(s) * (GROUND - 2 * margin - gap);
  const r = nextRand(s);
  const fruit: Pipe['fruit'] = r < 0.05 ? 'gold' : r < 0.62 ? 'pink' : 'none';
  const fruitY = gapY + (nextRand(s) - 0.5) * (gap * 0.45);
  s.pipes.push({ x: s.nextPipeX, gapY, gap, passed: false, fruit, fruitY, fruitTaken: false });
  s.nextPipeX += PIPE_SPACING;
}

export function createState(seed: number): State {
  const s: State = {
    frame: 0,
    y: H * 0.42,
    vy: 0,
    score: 0,
    pipesPassed: 0,
    fruits: 0,
    combo: 0,
    invincible: 0,
    pipes: [],
    nextPipeX: W + 160,
    dead: false,
    started: false,
    rng: seed | 0,
    events: [],
  };
  for (let i = 0; i < 3; i++) spawnPipe(s);
  return s;
}

/** Avance d'une image. `tap` = le joueur a tapé pendant cette image. */
export function step(s: State, tap: boolean): void {
  s.events = [];
  if (s.dead) return;
  if (!s.started) {
    if (!tap) return; // la partie commence au premier tap
    s.started = true;
  }
  s.frame++;

  if (tap) {
    s.vy = FLAP;
    s.events.push('flap');
  }
  s.vy = Math.min(MAX_FALL, s.vy + GRAVITY);
  s.y += s.vy;
  if (s.y < PLAYER_R) {
    s.y = PLAYER_R;
    s.vy = 0;
  }
  if (s.invincible > 0) s.invincible--;

  const speed = speedAt(s.pipesPassed);
  for (const p of s.pipes) p.x -= speed;
  s.nextPipeX -= speed;
  while (s.pipes.length && s.pipes[0].x + PIPE_W < -20) s.pipes.shift();
  while (s.nextPipeX < W + PIPE_SPACING) spawnPipe(s);

  for (const p of s.pipes) {
    // fruit (au centre du passage)
    if (p.fruit !== 'none' && !p.fruitTaken) {
      const fx = p.x + PIPE_W / 2;
      const dx = fx - PLAYER_X;
      const dy = p.fruitY - s.y;
      if (dx * dx + dy * dy < (PLAYER_R + 16) * (PLAYER_R + 16)) {
        p.fruitTaken = true;
        s.fruits++;
        if (p.fruit === 'gold') {
          s.combo++;
          s.score += 10 * multiplier(s.combo);
          s.invincible = 180;
          s.events.push('gold');
        } else {
          s.combo++;
          s.score += 3 * multiplier(s.combo);
          s.events.push('fruit');
        }
      }
    }
    // obstacle franchi
    if (!p.passed && p.x + PIPE_W < PLAYER_X - PLAYER_R) {
      p.passed = true;
      s.pipesPassed++;
      s.score += 1;
      if (p.fruit !== 'none' && !p.fruitTaken) s.combo = 0; // fruit raté : la série repart à zéro
      s.events.push('pass');
    }
    // collision avec les rayons
    if (s.invincible === 0 && PLAYER_X + PLAYER_R > p.x + 4 && PLAYER_X - PLAYER_R < p.x + PIPE_W - 4) {
      const top = p.gapY - p.gap / 2;
      const bottom = p.gapY + p.gap / 2;
      if (s.y - PLAYER_R + 3 < top || s.y + PLAYER_R - 3 > bottom) s.dead = true;
    }
  }

  if (s.y + PLAYER_R >= GROUND) {
    s.y = GROUND - PLAYER_R;
    s.dead = true;
  }
  if (s.frame >= MAX_FRAMES) s.dead = true;
  if (s.dead) s.events.push('hit');
}

/**
 * Rejoue une partie complète (vérification serveur).
 * `taps` = numéros d'image (avant l'image) où le joueur a tapé, triés ; le premier lance la partie.
 */
export function simulate(seed: number, taps: number[]): { score: number; frames: number; fruits: number; ok: boolean } {
  const s = createState(seed);
  const tapSet = new Set(taps);
  // image 0 : premier tap obligatoire pour démarrer
  if (!tapSet.has(0)) return { score: 0, frames: 0, fruits: 0, ok: false };
  let i = 0;
  while (!s.dead && i <= MAX_FRAMES) {
    step(s, tapSet.has(s.frame) && (s.started || s.frame === 0));
    i++;
  }
  return { score: s.score, frames: s.frame, fruits: s.fruits, ok: s.dead };
}
