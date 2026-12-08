'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Ban, Check, Download, Heart, Loader2, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';

type Player = {
  id: string;
  pseudo: string;
  email: string;
  rank: number | null;
  best_score: number;
  best_at: string | null;
  practice_best?: number;
  runs_count: number;
  runs_today: number;
  lives_per_day: number;
  bonus_lives: number;
  proof_status: 'none' | 'pending' | 'approved' | 'rejected';
  banned: boolean;
  ip: string | null;
  user_agent: string | null;
  same_ip: number;
  created_at: string;
};
type Proof = {
  id: string;
  player_id: string;
  pseudo: string;
  status: 'pending' | 'approved' | 'rejected';
  reason: string | null;
  created_at: string;
};
type Data = {
  season: { season: string; name: string; startsAt: string; endsAt: string; status: string; prizes: string[]; livesPerDay: number };
  storage: 'supabase' | 'memory';
  players: Player[];
  proofs: Proof[];
};

function parisTime(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parisTimeSec(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** Écart lisible entre deux inscriptions */
function gap(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${String(m % 60).padStart(2, '0')}`;
  return `${Math.round(h / 24)} jours`;
}

/**
 * Clé de regroupement : IPv4 exacte, ou les 4 premiers blocs d'une IPv6 (/64).
 * Un téléphone en IPv6 change souvent la fin de son adresse, pas le début.
 */
function networkKey(ip: string): { key: string; v6: boolean } {
  if (!ip.includes(':')) return { key: ip, v6: false };
  const parts = ip.toLowerCase().split('::')[0].split(':').filter(Boolean);
  const full = ip.includes('::') ? [...parts, '0', '0', '0', '0'].slice(0, 4) : parts.slice(0, 4);
  return { key: `${full.join(':')}::/64`, v6: true };
}

const MULTI: Record<number, string> = { 2: 'Double compte', 3: 'Triple compte', 4: 'Quadruple compte', 5: 'Quintuple compte' };

type Group = {
  key: string;
  v6: boolean;
  accounts: Player[];
  level: 'high' | 'medium' | 'low';
  reasons: string[];
};

function suspectGroups(players: Player[]): Group[] {
  const map = new Map<string, { v6: boolean; accounts: Player[] }>();
  for (const p of players) {
    if (!p.ip) continue;
    const { key, v6 } = networkKey(p.ip);
    const g = map.get(key) || { v6, accounts: [] };
    g.accounts.push(p);
    map.set(key, g);
  }
  const groups: Group[] = [];
  for (const [key, g] of map) {
    if (g.accounts.length < 2) continue;
    const accounts = [...g.accounts].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const reasons: string[] = [];
    const times = accounts.map((a) => new Date(a.created_at).getTime());
    const minGap = Math.min(...times.slice(1).map((t, i) => t - times[i]));
    const devices = new Set(accounts.map((a) => shortDevice(a.user_agent)));
    const sameUa = new Set(accounts.map((a) => a.user_agent || '')).size === 1;
    if (minGap < 30 * 60_000) reasons.push(`inscriptions à ${gap(minGap)} d'écart`);
    if (sameUa) reasons.push('exactement le même appareil et navigateur');
    else if (devices.size === 1) reasons.push('même type d’appareil');
    const level = minGap < 30 * 60_000 && sameUa ? 'high' : minGap < 30 * 60_000 || sameUa ? 'medium' : 'low';
    groups.push({ key, v6: g.v6, accounts, level, reasons });
  }
  const order = { high: 0, medium: 1, low: 2 };
  return groups.sort(
    (a, b) =>
      order[a.level] - order[b.level] ||
      b.accounts.length - a.accounts.length ||
      b.accounts[b.accounts.length - 1].created_at.localeCompare(a.accounts[a.accounts.length - 1].created_at)
  );
}

function shortDevice(ua: string | null) {
  if (!ua) return '';
  const os = ['iPhone', 'iPad', 'Android', 'Windows', 'Macintosh', 'Linux'].find((o) => ua.includes(o))?.replace('Macintosh', 'Mac') || '';
  const browser =
    /SnapChat|Instagram|TikTok/i.exec(ua)?.[0] ||
    (/CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : '');
  return [os, browser].filter(Boolean).join(' · ');
}

/** Capture chargée à la demande (l'API admin demande l'en-tête d'authentification) */
function ProofImage({ id, getAuthHeaders, onZoom }: { id: string; getAuthHeaders: () => Record<string, string>; onZoom: (src: string) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/rush?proof=${encodeURIComponent(id)}`, { headers: getAuthHeaders(), cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => alive && j.image && setSrc(j.image))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, getAuthHeaders]);
  if (!src) return <div className="flex h-64 items-center justify-center rounded-lg bg-black"><Loader2 className="h-5 w-5 animate-spin text-white/40" /></div>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="Preuve Snap" className="h-64 w-full cursor-zoom-in rounded-lg bg-black object-contain" onClick={() => onZoom(src)} />
  );
}

const STATUS: Record<string, string> = { upcoming: 'À venir', open: 'En cours', ended: 'Terminé' };
const PROOF: Record<Player['proof_status'], string> = { none: '', pending: 'Preuve à valider', approved: 'Vie Snap ✓', rejected: 'Preuve refusée' };

export default function RushAdminPanel({ getAuthHeaders }: { getAuthHeaders: () => Record<string, string> }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/rush', { headers: getAuthHeaders(), cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erreur');
      setData(json);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (id: string, body: Record<string, unknown>) => {
    setBusyId(id);
    try {
      const res = await fetch('/api/admin/rush', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erreur');
      await load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const players = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!data) return [];
    return s ? data.players.filter((p) => [p.pseudo, p.email, p.ip].some((v) => v?.toLowerCase().includes(s))) : data.players;
  }, [data, q]);

  const pending = data?.proofs.filter((p) => p.status === 'pending') || [];
  const groups = useMemo(() => (data ? suspectGroups(data.players) : []), [data]);

  /** Exclut plusieurs comptes d'un coup (ex. tous sauf le premier inscrit) */
  const banMany = async (list: Player[]) => {
    if (!list.length) return;
    if (!confirm(`Exclure ${list.map((p) => p.pseudo).join(', ')} du concours ?`)) return;
    setBusyId('many');
    try {
      for (const p of list) {
        await fetch('/api/admin/rush', {
          method: 'POST',
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ban', playerId: p.id }),
        });
      }
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['place', 'pseudo', 'email', 'meilleur score', 'atteint le', 'parties', 'vie snap', 'exclu', 'ip', 'inscrit le'],
      ...data.players.map((p) => [
        p.rank ?? '',
        p.pseudo,
        p.email,
        p.best_score,
        parisTime(p.best_at),
        p.runs_count,
        p.proof_status === 'approved' ? 'oui' : '',
        p.banned ? 'oui' : '',
        p.ip ?? '',
        parisTime(p.created_at),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `eleven-rush-${data.season.season}.csv`;
    a.click();
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center py-20 text-white/60">
        {error ? (
          <p className="flex items-center gap-2 text-red-400">
            <AlertCircle className="h-4 w-4" /> {error}
          </p>
        ) : (
          <Loader2 className="h-6 w-6 animate-spin" />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Saison */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white">
        <div className="flex-1">
          <p className="font-display text-2xl tracking-wide">{data.season.name} · saison {data.season.season}</p>
          <p className="text-white/60">
            {STATUS[data.season.status]} · du {parisTime(data.season.startsAt)} au {parisTime(data.season.endsAt)} ·{' '}
            {data.season.livesPerDay} vies/jour · lots : {data.season.prizes.join(' / ')}
          </p>
          <p className="text-white/60">
            {data.players.length} inscrits · page publique : <a href="/rush" target="_blank" className="text-primary underline">/rush</a>
          </p>
        </div>
        <button onClick={exportCsv} className="flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 hover:bg-white/5">
          <Download className="h-4 w-4" /> Export CSV
        </button>
        <button onClick={load} className="flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 hover:bg-white/5">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Actualiser
        </button>
      </div>
      {data.storage === 'memory' && (
        <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-300">
          Données en mémoire (pas de Supabase) : elles disparaissent au redémarrage du serveur.
        </p>
      )}

      {/* Preuves */}
      <section>
        <h3 className="mb-3 font-display text-xl tracking-wide text-white">
          Preuves Snap à valider <span className="text-primary">({pending.length})</span>
        </h3>
        {pending.length === 0 ? (
          <p className="text-sm text-white/50">Aucune preuve en attente.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {pending.map((pr) => (
              <div key={pr.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                <ProofImage id={pr.id} getAuthHeaders={getAuthHeaders} onZoom={setZoom} />
                <p className="mt-2 font-semibold text-white">{pr.pseudo}</p>
                <p className="text-xs text-white/50">{parisTime(pr.created_at)}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    disabled={busyId === pr.id}
                    onClick={() => act(pr.id, { action: 'approve', proofId: pr.id })}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-green-500/20 py-2 text-sm font-semibold text-green-300 hover:bg-green-500/30"
                  >
                    <Check className="h-4 w-4" /> Valider
                  </button>
                  <button
                    disabled={busyId === pr.id}
                    onClick={() => {
                      const reason = prompt('Motif du refus (facultatif) :');
                      if (reason !== null) void act(pr.id, { action: 'reject', proofId: pr.id, reason });
                    }}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-red-500/20 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/30"
                  >
                    <X className="h-4 w-4" /> Refuser
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Comptes multiples : même adresse IP */}
      <section>
        <h3 className="mb-1 flex items-center gap-2 font-display text-xl tracking-wide text-white">
          <ShieldAlert className="h-5 w-5 text-amber-400" /> Comptes suspects (même adresse IP){' '}
          <span className="text-amber-300">({groups.length})</span>
        </h3>
        <p className="mb-3 text-xs text-white/50">
          Comptes inscrits depuis la même connexion, du premier au dernier. Attention : une même IP peut aussi être une
          famille, une colocation ou un wifi public. Le plus suspect : des inscriptions à quelques minutes d&apos;écart
          depuis exactement le même appareil.
        </p>
        {groups.length === 0 ? (
          <p className="text-sm text-white/50">Aucun compte multiple détecté.</p>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => {
              const n = g.accounts.length;
              const active = g.accounts.filter((p) => !p.banned);
              const tone =
                g.level === 'high'
                  ? 'border-red-500/40 bg-red-500/5'
                  : g.level === 'medium'
                    ? 'border-amber-500/40 bg-amber-500/5'
                    : 'border-white/10 bg-white/5';
              return (
                <div key={g.key} className={`rounded-xl border p-3 ${tone}`}>
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                    <span
                      className={`rounded-lg px-2 py-0.5 font-display text-lg tracking-wide ${
                        g.level === 'high' ? 'bg-red-500/20 text-red-300' : g.level === 'medium' ? 'bg-amber-500/20 text-amber-300' : 'bg-white/10 text-white'
                      }`}
                    >
                      {MULTI[n] || `${n} comptes`}
                    </span>
                    <span className="font-mono text-xs text-white/70">
                      {g.key}
                      {g.v6 && <span className="ml-1 text-white/40">(même réseau IPv6)</span>}
                    </span>
                    <span
                      className={`text-xs font-semibold ${g.level === 'high' ? 'text-red-300' : g.level === 'medium' ? 'text-amber-300' : 'text-white/50'}`}
                    >
                      {g.level === 'high' ? 'Très suspect' : g.level === 'medium' ? 'Suspect' : 'À vérifier'}
                      {g.reasons.length > 0 && ` · ${g.reasons.join(' · ')}`}
                    </span>
                    {active.length > 1 && (
                      <button
                        disabled={busyId !== null}
                        onClick={() => void banMany(active.slice(1))}
                        className="ml-auto flex items-center gap-1 rounded-lg border border-red-500/30 px-2 py-1 text-xs font-semibold text-red-300 hover:bg-red-500/10"
                      >
                        <Ban className="h-3.5 w-3.5" /> Exclure tous sauf le 1er
                      </button>
                    )}
                  </div>
                  <ol className="space-y-1">
                    {g.accounts.map((p, i) => {
                      const prev = i > 0 ? new Date(g.accounts[i - 1].created_at).getTime() : null;
                      const delta = prev === null ? null : new Date(p.created_at).getTime() - prev;
                      return (
                        <li
                          key={p.id}
                          className={`grid grid-cols-[2rem_1fr] gap-x-2 rounded-lg bg-black/30 px-2 py-1.5 text-sm text-white sm:grid-cols-[2rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-center ${
                            p.banned ? 'opacity-50' : ''
                          }`}
                        >
                          <span className="row-span-3 self-center text-center font-display text-xl text-white/60 sm:row-span-1">{i + 1}</span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold">
                              {p.pseudo}
                              {i === 0 && <span className="ml-1 rounded bg-green-500/20 px-1.5 text-xs text-green-300">1er inscrit</span>}
                              {p.banned && <span className="ml-1 rounded bg-red-500/20 px-1.5 text-xs text-red-300">exclu</span>}
                            </p>
                            <p className="truncate text-xs text-white/50">{p.email}</p>
                          </div>
                          <div className="text-xs">
                            <p className="text-white/80">{parisTimeSec(p.created_at)}</p>
                            <p className="text-white/50">
                              {delta === null ? 'premier compte' : `+ ${gap(delta)} après le n°${i}`}
                            </p>
                          </div>
                          <div className="text-xs text-white/60">
                            <p>{shortDevice(p.user_agent) || 'appareil inconnu'}</p>
                            <p>
                              concours {p.best_score} · entraînement {p.practice_best ?? 0}
                              {p.rank ? ` · ${p.rank}e` : ''}
                            </p>
                            {g.v6 && <p className="font-mono text-white/40">{p.ip}</p>}
                          </div>
                          <button
                            title={p.banned ? 'Réintégrer' : 'Exclure du concours'}
                            disabled={busyId !== null}
                            onClick={() => {
                              if (p.banned || confirm(`Exclure ${p.pseudo} du concours ?`))
                                void act(p.id, { action: p.banned ? 'unban' : 'ban', playerId: p.id });
                            }}
                            className={`col-start-2 mt-1 w-fit rounded-lg border p-1.5 sm:col-start-auto sm:mt-0 ${p.banned ? 'border-green-500/30 text-green-300' : 'border-red-500/30 text-red-300'} hover:bg-white/5`}
                          >
                            {p.banned ? <Check className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Joueurs */}
      <section>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h3 className="flex-1 font-display text-xl tracking-wide text-white">Classement et joueurs</h3>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Pseudo, e-mail, IP…"
              className="rounded-xl border border-white/10 bg-black/40 py-2 pl-9 pr-3 text-sm text-white outline-none"
            />
          </div>
        </div>
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-sm text-white">
            <thead className="bg-white/5 text-xs uppercase text-white/50">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Joueur</th>
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Parties</th>
                <th className="px-3 py-2">Vies</th>
                <th className="px-3 py-2">Appareil</th>
                <th className="px-3 py-2">Inscrit</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.id} className={`border-t border-white/5 ${p.banned ? 'opacity-50' : ''}`}>
                  <td className="px-3 py-2 font-display text-lg">
                    {p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank ?? '—'}
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-semibold">
                      {p.pseudo} {p.banned && <span className="ml-1 rounded bg-red-500/20 px-1.5 text-xs text-red-300">exclu</span>}
                    </p>
                    <p className="text-xs text-white/50">{p.email}</p>
                    {p.proof_status !== 'none' && (
                      <p className={`text-xs ${p.proof_status === 'approved' ? 'text-green-400' : p.proof_status === 'pending' ? 'text-amber-300' : 'text-red-300'}`}>
                        {PROOF[p.proof_status]}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-display text-xl">{p.best_score}</p>
                    <p className="text-xs text-white/50">{parisTime(p.best_at)}</p>
                  </td>
                  <td className="px-3 py-2">{p.runs_count}</td>
                  <td className="px-3 py-2">
                    <p>
                      {p.runs_today}/{p.lives_per_day} auj.
                    </p>
                    {p.bonus_lives > 0 && <p className="text-xs text-amber-300">+{p.bonus_lives} offerte(s)</p>}
                  </td>
                  <td className="px-3 py-2 text-xs text-white/60">
                    <p>{shortDevice(p.user_agent)}</p>
                    <p>
                      {p.ip}
                      {p.same_ip > 1 && (
                        <span className="ml-1 rounded bg-amber-500/20 px-1.5 text-amber-300">{p.same_ip} comptes</span>
                      )}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-xs text-white/60">{parisTime(p.created_at)}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-1">
                      <button
                        title="Vies offertes en plus chaque jour"
                        disabled={busyId === p.id}
                        onClick={() => {
                          const v = prompt(`Vies offertes en plus chaque jour pour ${p.pseudo} (0 à 5) :`, String(p.bonus_lives));
                          if (v !== null) void act(p.id, { action: 'bonus', playerId: p.id, lives: Number(v) });
                        }}
                        className="rounded-lg border border-white/10 p-1.5 hover:bg-white/5"
                      >
                        <Heart className="h-4 w-4" />
                      </button>
                      <button
                        title={p.banned ? 'Réintégrer' : 'Exclure du concours'}
                        disabled={busyId === p.id}
                        onClick={() => {
                          if (p.banned || confirm(`Exclure ${p.pseudo} du concours ?`))
                            void act(p.id, { action: p.banned ? 'unban' : 'ban', playerId: p.id });
                        }}
                        className={`rounded-lg border p-1.5 ${p.banned ? 'border-green-500/30 text-green-300' : 'border-red-500/30 text-red-300'} hover:bg-white/5`}
                      >
                        {p.banned ? <Check className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {players.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-white/50">
                    Aucun joueur.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {zoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4" onClick={() => setZoom(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="Preuve" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  );
}
