'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Clapperboard, Heart, Loader2, Medal, Share2, Trophy, Volume2, VolumeX } from 'lucide-react';
import { siteConfig } from '@/config/site';
import { H, W, createState, speedAt, step, type State } from '@/lib/rush/engine';
import { Renderer, Sfx } from './draw';
import RushIntro from './RushIntro';

type Me = {
  pseudo: string;
  best: number;
  rank: number | null;
  practiceBest: number;
  practiceRank: number | null;
  livesLeft: number;
  livesPerDay: number;
  proofStatus: 'none' | 'pending' | 'approved' | 'rejected';
  banned: boolean;
};
type RushState = {
  window: { season: string; startsAt: string; endsAt: string; status: 'upcoming' | 'open' | 'ended' };
  name: string;
  prizes: string[];
  livesPerDayBase: number;
  leaderboard: { rank: number; pseudo: string; score: number }[];
  practiceLeaderboard: { rank: number; pseudo: string; score: number }[];
  me: Me | null;
};
type Run = { mode: 'ranked' | 'practice'; seed: number; runId?: string };
type Result = { score: number; ranked: boolean; practiceBoard?: boolean; ok: boolean; improved: boolean; error?: string };

const SNAP = siteConfig.social.snapchat;

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Erreur réseau'), { data });
  return data as T;
}

function useNow(active: boolean) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [active]);
  return now;
}

function countdown(iso: string, now: number) {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return '0s';
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${d > 0 ? `${d}j ` : ''}${h}h ${String(m).padStart(2, '0')}min ${String(s).padStart(2, '0')}s`;
}

function countdownParts(iso: string, now: number) {
  const ms = Math.max(0, new Date(iso).getTime() - now);
  return [
    [Math.floor(ms / 86_400_000), 'jours'],
    [Math.floor((ms % 86_400_000) / 3_600_000), 'heures'],
    [Math.floor((ms % 3_600_000) / 60_000), 'min'],
    [Math.floor((ms % 60_000) / 1000), 'sec'],
  ] as const;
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

/* ═════════════ Zone de jeu (canvas) ═════════════ */
function GameCanvas({
  run,
  best,
  sfx,
  onEnd,
}: {
  run: Run;
  best: number;
  sfx: Sfx;
  onEnd: (r: { taps: number[]; score: number }) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const s: State = createState(run.seed);
    const r = new Renderer();
    const taps: number[] = [];
    let pending = false;
    let acc = 0;
    let last = performance.now();
    let raf = 0;
    let ended = false;
    let deadFor = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const tap = (e?: Event) => {
      e?.preventDefault();
      sfx.unlock();
      if (!s.dead) pending = true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') tap(e);
    };
    canvas.addEventListener('pointerdown', tap);
    window.addEventListener('keydown', onKey);

    const loop = (now: number) => {
      acc += Math.min(250, now - last);
      last = now;
      let steps = 0;
      while (acc >= 1000 / 60 && steps < 8) {
        acc -= 1000 / 60;
        steps++;
        if (s.dead) {
          deadFor++;
          continue;
        }
        if (!s.started && !pending) continue; // en attente du premier tap
        const t = pending;
        pending = false;
        if (t) taps.push(s.frame);
        const speed = speedAt(s.pipesPassed);
        step(s, t);
        r.afterStep(s, speed);
        for (const ev of s.events) {
          if (ev === 'flap') sfx.flap();
          else if (ev === 'pass') sfx.pass();
          else if (ev === 'fruit') sfx.fruit();
          else if (ev === 'gold') sfx.gold();
          else if (ev === 'hit') {
            sfx.hit();
            navigator.vibrate?.(120);
          }
        }
      }
      if (steps === 8) acc = 0;
      const scale = canvas.width / W;
      ctx.setTransform(scale, 0, 0, canvas.height / H, 0, 0);
      r.draw(ctx, s, { best });
      if (!s.started) {
        ctx.textAlign = 'center';
        ctx.font = '34px "Bebas Neue", Impact, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(run.mode === 'practice' ? 'ENTRAÎNEMENT' : 'PARTIE CLASSÉE', W / 2, H * 0.24);
        ctx.font = '22px "Bebas Neue", Impact, sans-serif';
        ctx.fillStyle = Math.floor(performance.now() / 500) % 2 ? '#FF2A85' : '#fff';
        ctx.fillText('TAPE POUR DÉCOLLER', W / 2, H * 0.6);
      }
      if (s.dead && deadFor > 40 && !ended) {
        ended = true;
        endRef.current({ taps: [...taps], score: s.score });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', tap);
    };
  }, [run, best, sfx]);

  return (
    <canvas
      ref={canvasRef}
      className="block w-full touch-none select-none rounded-2xl"
      style={{ aspectRatio: `${W} / ${H}` }}
      aria-label="Zone de jeu Eleven Rush : tapez pour faire voler Capitaine Onze"
    />
  );
}

/* ═════════════ Écran d'accueil (aperçu animé) ═════════════ */
function TitleCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const r = new Renderer();
    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = 260 * dpr;
    c.height = 170 * dpr;
    const loop = () => {
      r.t++;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, 260, 170);
      ctx.save();
      ctx.translate(130, 92 + Math.sin(r.t / 14) * 7);
      ctx.scale(3, 3);
      if (r.t % 40 === 0) r.lastFlap = r.t;
      r.drawCaptain(ctx, 0, 0, -2, 0, false);
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="relative mx-auto w-fit">
      <div className="absolute inset-x-8 bottom-1 h-6 rounded-[50%] bg-primary/40 blur-xl" aria-hidden />
      <canvas ref={ref} style={{ width: 260, height: 170 }} className="relative block" aria-hidden />
    </div>
  );
}

/* ═════════════ Compression de la capture Snap ═════════════ */
async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Image illisible'));
      i.src = url;
    });
    for (const [max, q] of [
      [900, 0.72],
      [720, 0.6],
      [560, 0.5],
    ] as const) {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', q);
      if (data.length < 580_000) return data;
    }
    throw new Error('Image trop lourde');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ═════════════ Page du concours ═════════════ */
export default function RushGame() {
  const [state, setState] = useState<RushState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [formMode, setFormMode] = useState<'register' | 'recover'>('register');
  const [pseudo, setPseudo] = useState('');
  const [email, setEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [proofMsg, setProofMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  // onglet du classement (null = automatique : entraînement avant le début, concours ensuite)
  const [boardTab, setBoardTab] = useState<'contest' | 'practice' | null>(null);
  const sfxRef = useRef<Sfx | null>(null);
  if (!sfxRef.current) sfxRef.current = new Sfx();
  const sfx = sfxRef.current;
  const gameRef = useRef<HTMLDivElement>(null);
  const now = useNow(true);
  // cinématique : une fois par session (null = pas encore décidé, écran noir)
  const [intro, setIntro] = useState<boolean | null>(null);
  useEffect(() => {
    const seen = sessionStorage.getItem('rush-intro-seen') === '1';
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setIntro(!seen && !calm), 0);
    return () => clearTimeout(t);
  }, []);
  const closeIntro = useCallback(() => {
    sessionStorage.setItem('rush-intro-seen', '1');
    setIntro(false);
    window.scrollTo({ top: 0 });
  }, []);
  const introLayer =
    intro === null ? (
      <div className="fixed inset-0 z-[9999] bg-black" aria-hidden />
    ) : intro ? (
      <RushIntro sfx={sfx} subtitle="5 JOURS · 1 CLASSEMENT · DES BONS D'ACHAT À GAGNER" onDone={closeIntro} />
    ) : null;

  const refresh = useCallback(async () => {
    try {
      setState(await api<RushState>('/api/rush'));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const t = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  useEffect(() => {
    sfx.muted = muted;
  }, [muted, sfx]);

  const scrollToGame = () => setTimeout(() => gameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);

  const startRanked = async () => {
    setBusy(true);
    setResult(null);
    try {
      sfx.unlock();
      const r = await api<{ runId: string; seed: number }>('/api/rush/start', {});
      setRun({ mode: 'ranked', seed: r.seed, runId: r.runId });
      scrollToGame();
    } catch (e) {
      setResult({ score: 0, ranked: true, ok: false, improved: false, error: (e as Error).message });
      void refresh();
    } finally {
      setBusy(false);
    }
  };

  const startPractice = async () => {
    sfx.unlock();
    setResult(null);
    // inscrit : partie d'entraînement vérifiée par le serveur (classement d'entraînement)
    if (state?.me && !state.me.banned && state.window.status !== 'ended') {
      setBusy(true);
      try {
        const r = await api<{ runId: string; seed: number }>('/api/rush/start', { mode: 'practice' });
        setRun({ mode: 'practice', seed: r.seed, runId: r.runId });
        scrollToGame();
        return;
      } catch {
        /* serveur indisponible : entraînement local, non classé */
      } finally {
        setBusy(false);
      }
    }
    setRun({ mode: 'practice', seed: (Math.random() * 2 ** 31) | 0 });
    scrollToGame();
  };

  const onEnd = useCallback(
    async ({ taps, score }: { taps: number[]; score: number }) => {
      const current = run;
      if (!current) return;
      if (current.mode === 'practice' && !current.runId) {
        setResult({ score, ranked: false, ok: true, improved: false });
        setRun(null);
        return;
      }
      setBusy(true);
      try {
        const r = await api<{ ok: boolean; score: number; improved: boolean; state: RushState }>('/api/rush/finish', {
          runId: current.runId,
          taps,
          score,
        });
        setState(r.state);
        setResult({ score: r.score, ranked: current.mode === 'ranked', practiceBoard: current.mode === 'practice', ok: r.ok, improved: r.improved });
        setBoardTab(current.mode === 'practice' ? 'practice' : 'contest');
        if (r.improved) sfx.record();
      } catch (e) {
        setResult({ score, ranked: true, ok: false, improved: false, error: (e as Error).message });
      } finally {
        setRun(null);
        setBusy(false);
      }
    },
    [run, sfx]
  );

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const s = await api<RushState>(formMode === 'register' ? '/api/rush/register' : '/api/rush/recover', {
        pseudo,
        email,
      });
      setState(s);
    } catch (err) {
      const data = (err as { data?: { recover?: boolean } }).data;
      setFormError((err as Error).message);
      if (data?.recover) setFormMode('recover');
    } finally {
      setBusy(false);
    }
  };

  const sendProof = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setProofMsg(null);
    try {
      const image = await compressImage(file);
      setState(await api<RushState>('/api/rush/proof', { image }));
      setProofMsg('Preuve envoyée ! Elle sera vérifiée rapidement.');
    } catch (e) {
      setProofMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/rush`;
    const text = `Je joue à ${state?.name || 'Eleven Rush'} sur Eleven Shop : viens me battre au classement ! 🐉`;
    try {
      if (navigator.share) await navigator.share({ title: state?.name, text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setProofMsg('Lien copié : colle-le dans ta story Snap !');
      }
    } catch {
      /* partage annulé */
    }
  };

  if (!state) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-text-muted">
        {introLayer}
        {loadError ? <p>{loadError}</p> : <Loader2 className="h-6 w-6 animate-spin" />}
      </div>
    );
  }

  const { window: win, me, leaderboard } = state;
  const tab = boardTab ?? (win.status === 'upcoming' ? 'practice' : 'contest');
  const board = tab === 'practice' ? state.practiceLeaderboard ?? [] : leaderboard;
  const myRank = tab === 'practice' ? me?.practiceRank : me?.rank;
  const myBest = tab === 'practice' ? me?.practiceBest : me?.best;
  const open = win.status === 'open';
  // prochain joueur à dépasser
  const target = me
    ? [...leaderboard].reverse().find((r) => r.score > me.best && r.pseudo !== me.pseudo) ?? null
    : null;

  return (
    <div className="space-y-6">
      {introLayer}
      {/* ── Bandeau saison ── */}
      <div className="rush-panel rush-panel-hero p-5 text-center">
        <TitleCanvas />
        <p className="mt-1 font-display text-sm tracking-[0.35em] text-primary">
          {win.status === 'upcoming' && '◆ LE CONCOURS COMMENCE DANS ◆'}
          {win.status === 'open' && '◆ EN DIRECT · FIN DANS ◆'}
          {win.status === 'ended' && 'LE CONCOURS EST TERMINÉ'}
        </p>
        {win.status !== 'ended' && (
          <div className="mt-3 flex justify-center gap-2 sm:gap-3" aria-label={now ? countdown(win.status === 'upcoming' ? win.startsAt : win.endsAt, now) : undefined}>
            {countdownParts(win.status === 'upcoming' ? win.startsAt : win.endsAt, now ?? Date.parse(win.startsAt)).map(([v, label]) => (
              <div key={label} className="rush-digit">
                <span className="font-display text-4xl leading-none text-white md:text-5xl">{now ? String(v).padStart(2, '0') : '--'}</span>
                <span className="mt-1 text-[10px] uppercase tracking-widest text-white/50">{label}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {state.prizes.map((p, i) => (
            <div
              key={p}
              className={`rush-prize flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm text-white ${i === 0 ? 'rush-prize-gold' : ''}`}
            >
              <Medal className={`h-5 w-5 ${i === 0 ? 'text-amber-400' : 'text-zinc-300'}`} />
              <span className="font-display text-lg tracking-wide">{i + 1}{i === 0 ? 'ER' : 'E'}</span> {p}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setIntro(true)}
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-white/50 hover:text-primary"
        >
          <Clapperboard className="h-3.5 w-3.5" /> Revoir la cinématique
        </button>
      </div>

      {/* ── Zone joueur / jeu ── */}
      <div ref={gameRef} className="mx-auto w-full max-w-[420px]">
        {run ? (
          <div className="rush-screen relative">
            <GameCanvas run={run} best={me?.best || 0} sfx={sfx} onEnd={onEnd} />
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="absolute left-3 top-3 rounded-full bg-black/50 p-2 text-white"
              aria-label={muted ? 'Activer le son' : 'Couper le son'}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            {busy && (
              <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/60 text-white">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Vérification du score…
              </div>
            )}
          </div>
        ) : (
          <div className="rush-panel space-y-4 p-5">
            {result && (
              <div className="rounded-xl bg-black/40 p-4 text-center">
                {result.error ? (
                  <p className="text-sm text-red-400">{result.error}</p>
                ) : (
                  <>
                    <p className="text-xs uppercase tracking-widest text-text-muted">
                      {result.ranked
                        ? 'Score enregistré'
                        : result.practiceBoard
                          ? 'Entraînement · classement d’entraînement'
                          : 'Entraînement (non classé)'}
                    </p>
                    <p className="rush-neon font-display text-7xl text-white">{result.score}</p>
                    {result.improved && (
                      <p className="font-display text-2xl text-amber-400">
                        {result.practiceBoard ? 'NOUVEAU RECORD D’ENTRAÎNEMENT !' : 'NOUVEAU RECORD !'}
                      </p>
                    )}
                    {(result.ranked || result.practiceBoard) && !result.ok && (
                      <p className="mt-1 text-sm text-red-400">Ce score n&apos;a pas pu être validé.</p>
                    )}
                  </>
                )}
              </div>
            )}

            {me ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-text-muted">Joueur</p>
                    <p className="font-display text-2xl tracking-wide text-white">{me.pseudo}</p>
                  </div>
                  {win.status === 'upcoming' ? (
                    <div className="text-right">
                      <p className="text-xs text-text-muted">Record entraînement · place</p>
                      <p className="font-display text-2xl text-white">
                        {me.practiceBest}{' '}
                        {me.practiceRank ? (
                          <span className="text-primary">· {me.practiceRank}{me.practiceRank === 1 ? 'er' : 'e'}</span>
                        ) : (
                          ''
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="text-right">
                      <p className="text-xs text-text-muted">Record · place</p>
                      <p className="font-display text-2xl text-white">
                        {me.best} {me.rank ? <span className="text-primary">· {me.rank}{me.rank === 1 ? 'er' : 'e'}</span> : ''}
                      </p>
                    </div>
                  )}
                </div>
                {me.banned ? (
                  <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-400">Votre compte a été exclu du concours.</p>
                ) : (
                  <>
                    <div className="flex items-center justify-center gap-1.5" aria-label={`${me.livesLeft} vie(s) restante(s) aujourd'hui`}>
                      {Array.from({ length: me.livesPerDay }, (_, i) => (
                        <Heart
                          key={i}
                          className={`h-8 w-8 ${i < me.livesLeft ? 'rush-heart fill-primary text-primary' : 'text-white/20'}`}
                        />
                      ))}
                      <span className="ml-2 text-sm text-text-muted">aujourd&apos;hui</span>
                    </div>
                    {target && (
                      <p className="text-center text-sm text-text-muted">
                        Encore <span className="font-bold text-white">{target.score - me.best + 1} pts</span> pour dépasser{' '}
                        <span className="font-semibold text-primary">{target.pseudo}</span> ({target.rank}
                        {target.rank === 1 ? 'er' : 'e'})
                      </p>
                    )}
                    {open && me.livesLeft > 0 ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={startRanked}
                        className="rush-start w-full rounded-xl bg-primary py-4 font-display text-3xl tracking-wider text-white transition hover:brightness-110 disabled:opacity-60"
                      >
                        {busy ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : '▶ JOUER (1 VIE)'}
                      </button>
                    ) : (
                      <p className="text-center text-sm text-text-muted">
                        {win.status === 'upcoming'
                          ? `Les parties classées s'ouvrent le ${formatDate(win.startsAt)}.`
                          : win.status === 'ended'
                            ? 'Le concours est terminé : merci d’avoir joué !'
                            : 'Plus de vie pour aujourd’hui : elles reviennent à minuit !'}
                      </p>
                    )}
                  </>
                )}
              </>
            ) : win.status !== 'ended' ? (
              <form onSubmit={submitForm} className="space-y-3">
                <div className="flex rounded-xl bg-black/40 p-1 text-sm">
                  {(['register', 'recover'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setFormMode(m);
                        setFormError(null);
                      }}
                      className={`flex-1 rounded-lg py-2 font-semibold ${formMode === m ? 'bg-primary text-white' : 'text-text-muted'}`}
                    >
                      {m === 'register' ? 'Je m’inscris' : 'Récupérer ma partie'}
                    </button>
                  ))}
                </div>
                <input
                  value={pseudo}
                  onChange={(e) => setPseudo(e.target.value)}
                  maxLength={16}
                  placeholder="Pseudo (3 à 16 caractères)"
                  autoComplete="nickname"
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none focus:border-primary"
                  required
                />
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  placeholder="Adresse e-mail"
                  autoComplete="email"
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-white outline-none focus:border-primary"
                  required
                />
                {formError && <p className="text-sm text-red-400">{formError}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="rush-start w-full rounded-xl bg-primary py-3.5 font-display text-2xl tracking-wider text-white disabled:opacity-60"
                >
                  {busy ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : formMode === 'register' ? 'PARTICIPER' : 'RETROUVER MA PARTIE'}
                </button>
                <p className="text-center text-xs text-text-muted">
                  Ton pseudo apparaît dans le classement. L&apos;e-mail sert uniquement à te contacter si tu gagnes et à
                  récupérer ta partie.
                </p>
              </form>
            ) : null}

            <button
              type="button"
              onClick={startPractice}
              disabled={busy}
              className={`w-full rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60 ${
                me && !me.banned && win.status === 'upcoming'
                  ? 'rush-start bg-primary font-display text-2xl tracking-wider'
                  : 'border border-white/15 hover:bg-white/5'
              }`}
            >
              {me && !me.banned && win.status !== 'ended'
                ? win.status === 'upcoming'
                  ? '🎮 S’ENTRAÎNER (ILLIMITÉ)'
                  : '🎮 S’entraîner (illimité, classement d’entraînement)'
                : '🎮 S’entraîner (gratuit, non classé)'}
            </button>
            {me && !me.banned && win.status === 'upcoming' && (
              <p className="text-center text-xs text-text-muted">
                Tes parties d&apos;entraînement comptent pour le classement d&apos;entraînement : prends la tête avant le
                début du concours !
              </p>
            )}
            {!me && win.status === 'upcoming' && (
              <p className="text-center text-xs text-text-muted">
                Inscris-toi pour apparaître au classement d&apos;entraînement.
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Classement (concours / entraînement) ── */}
      <section className="rush-panel p-5">
        <h2 className="mb-3 flex items-center gap-2 font-display text-3xl tracking-wide text-white">
          <Trophy className="h-6 w-6 text-amber-400" /> HIGH SCORES
          <span className="ml-auto flex items-center gap-1.5 text-xs tracking-widest text-primary">
            <span className="h-2 w-2 animate-pulse rounded-full bg-primary" /> LIVE
          </span>
        </h2>
        <div className="mb-3 flex rounded-xl bg-black/40 p-1 text-sm" role="tablist">
          {(['contest', 'practice'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setBoardTab(t)}
              className={`flex-1 rounded-lg py-2 font-display text-lg tracking-wider ${
                tab === t ? 'bg-primary text-white shadow-[0_0_16px_rgba(255,42,133,0.45)]' : 'text-text-muted hover:text-white'
              }`}
            >
              {t === 'contest' ? '🏆 Concours' : '🎮 Entraînement'}
            </button>
          ))}
        </div>
        {tab === 'practice' && (
          <p className="mb-3 text-xs text-text-muted">
            Classement pour s&apos;échauffer, sans lot : il ne compte pas pour le concours. Les scores sont vérifiés comme
            en partie classée.
          </p>
        )}
        {tab === 'contest' && win.status === 'upcoming' && (
          <p className="mb-3 text-xs text-text-muted">
            Le classement du concours s&apos;ouvre le {formatDate(win.startsAt)}.
          </p>
        )}
        {board.length === 0 ? (
          <p className="text-sm text-text-muted">Aucun score pour l&apos;instant : la première place est à prendre !</p>
        ) : (
          <ol className="space-y-1.5">
            {board.map((r) => (
              <li
                key={r.rank}
                className={`rush-row flex items-center gap-3 rounded-lg px-3 py-2 ${r.rank <= 3 ? `rush-row-${r.rank}` : ''} ${
                  me && r.pseudo === me.pseudo ? 'bg-primary/20 ring-1 ring-primary/50' : 'bg-white/5'
                }`}
              >
                <span className="w-7 text-center font-display text-xl text-white">
                  {r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}
                </span>
                <span className="flex-1 truncate font-semibold text-white">{r.pseudo}</span>
                <span className="font-display text-xl text-white">{r.score}</span>
              </li>
            ))}
          </ol>
        )}
        {me && myRank && myRank > board.length && (
          <p className="mt-3 text-center text-sm text-text-muted">
            Ta place : <span className="font-bold text-white">{myRank}e</span> avec {myBest} pts
          </p>
        )}
      </section>

      {/* ── Vie bonus Snap ── */}
      {me && !me.banned && win.status !== 'ended' && (
        <section className="rush-panel rush-panel-gold p-5">
          <h2 className="mb-2 flex items-center gap-2 font-display text-2xl tracking-wide text-white">
            <Heart className="h-5 w-5 fill-amber-400 text-amber-400" /> VIE BONUS SNAP
          </h2>
          {me.proofStatus === 'approved' ? (
            <p className="flex items-center gap-2 text-sm text-green-400">
              <Check className="h-4 w-4" /> Débloquée : tu as {me.livesPerDay} vies chaque jour !
            </p>
          ) : me.proofStatus === 'pending' ? (
            <p className="text-sm text-text-muted">Ta preuve est en cours de vérification. La vie bonus arrive dès qu&apos;elle est validée.</p>
          ) : (
            <>
              <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-text-muted">
                <li>
                  Publie une <b className="text-white">story Snap</b> qui parle d&apos;Eleven Rush et d&apos;Eleven Shop, avec le
                  lien du jeu et la mention <b className="text-white">@{SNAP}</b>.
                </li>
                <li>Fais une capture d&apos;écran de ta story publiée.</li>
                <li>Envoie-la ici : après vérification, tu gagnes <b className="text-white">+1 vie chaque jour</b>.</li>
              </ol>
              {me.proofStatus === 'rejected' && (
                <p className="mb-3 text-sm text-red-400">Ta preuve précédente a été refusée : tu peux en envoyer une nouvelle.</p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={share}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 py-3 text-sm font-semibold text-white hover:bg-white/5"
                >
                  <Share2 className="h-4 w-4" /> Partager le jeu
                </button>
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-bold text-black hover:brightness-110">
                  <Camera className="h-4 w-4" /> Envoyer ma capture
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={busy}
                    onChange={(e) => {
                      void sendProof(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </>
          )}
          {proofMsg && <p className="mt-3 text-sm text-white">{proofMsg}</p>}
        </section>
      )}

      {/* ── Comment jouer + règlement ── */}
      <section className="rush-panel p-5 text-sm text-text-muted">
        <h2 className="mb-2 font-display text-2xl tracking-wide text-white">COMMENT JOUER</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Tape sur l&apos;écran (ou espace) pour que Capitaine Onze donne un coup de jetpack.</li>
          <li>Passe entre les rayons : <b className="text-white">+1 point</b> par rayon franchi.</li>
          <li>
            Gobe les <b className="text-primary">fruits du dragon</b> : <b className="text-white">+3</b>. Enchaîne-les pour
            un combo ×2 puis ×3. Un fruit raté remet le combo à zéro.
          </li>
          <li>
            Le <b className="text-amber-400">fruit doré</b>, très rare : <b className="text-white">+10</b> et 3 secondes
            d&apos;invincibilité.
          </li>
          <li>Plus tu avances, plus ça va vite et plus les passages se resserrent.</li>
        </ul>
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold text-white">Règlement du concours</summary>
          <div className="mt-2 space-y-2">
            <p>
              Jeu gratuit et sans obligation d&apos;achat organisé par {siteConfig.name} ({siteConfig.contact.address}), du{' '}
              {formatDate(win.startsAt)} au {formatDate(win.endsAt)} (heure de Paris).
            </p>
            <p>
              Inscription avec un pseudo et une adresse e-mail valide, une seule inscription par personne et par adresse.
              Chaque joueur dispose de {state.livesPerDayBase} parties classées par jour (remise à zéro à minuit), plus une
              partie bonus par jour après validation d&apos;une story Snap. Une partie lancée puis abandonnée compte comme
              jouée.
            </p>
            <p>
              Le classement retient la meilleure partie de chaque joueur. En cas d&apos;égalité, le joueur qui a atteint le
              score en premier passe devant. À la fin du concours, le 1er gagne {state.prizes[0]} et le 2e{' '}
              {state.prizes[1]}. Les gagnants sont contactés par e-mail et annoncés sur Snapchat (@{SNAP}).
            </p>
            <p>
              Chaque score est vérifié par le serveur. Toute tentative de triche, inscription multiple ou pseudo
              inapproprié entraîne l&apos;exclusion du concours. Les données collectées (pseudo, e-mail, adresse IP,
              capture d&apos;écran envoyée) servent uniquement à l&apos;organisation du concours et sont supprimées après
              la remise des lots ; voir la page Confidentialité.
            </p>
          </div>
        </details>
      </section>
    </div>
  );
}
