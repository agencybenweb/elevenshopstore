'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Ban, Check, Download, Heart, Loader2, RefreshCw, Search, X } from 'lucide-react';

type Player = {
  id: string;
  pseudo: string;
  email: string;
  rank: number | null;
  best_score: number;
  best_at: string | null;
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
