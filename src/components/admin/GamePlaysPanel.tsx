'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatPrice } from '@/hooks/use-utils';
import type { GamePlayRow } from '@/lib/game-plays';
import { AlertCircle, Loader2, MapPin, Phone, RefreshCw, Search } from 'lucide-react';

const STATUS_LABEL: Record<string, string> = {
  new: 'Nouvelle',
  taken: 'Prise',
  delivering: 'En livraison',
  arriving: 'Arrivé',
  delivered: 'Livrée',
  cancelled: 'Annulée',
};

function parisTime(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 ...) Safari" → "iPhone · Safari" */
function shortDevice(ua: string | null) {
  if (!ua) return '';
  const os = ['iPhone', 'iPad', 'Android', 'Windows', 'Macintosh', 'Linux']
    .find((o) => ua.includes(o))
    ?.replace('Macintosh', 'Mac') || '';
  const browser =
    /SnapChat|Instagram|FBAN|FBAV|TikTok/i.exec(ua)?.[0]?.replace(/FBA[NV]/, 'Facebook') ||
    (/Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : '');
  return [os, browser].filter(Boolean).join(' · ');
}

const isUsed = (r: GamePlayRow) => !!r.usedOrder && r.usedOrder.status !== 'cancelled';

type KindFilter = 'all' | 'win' | 'consolation';
type UsedFilter = 'all' | 'used' | 'unused';

export default function GamePlaysPanel({
  getAuthHeaders,
}: {
  getAuthHeaders: () => Record<string, string>;
}) {
  const [rows, setRows] = useState<GamePlayRow[]>([]);
  const [storage, setStorage] = useState<'supabase' | 'memory' | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<KindFilter>('all');
  const [used, setUsed] = useState<UsedFilter>('all');
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/game-plays', { headers: getAuthHeaders(), cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur');
      setRows(data.plays || []);
      setStorage(data.storage);
      setStorageError(data.storageError);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    load();
  }, [load]);

  const stats = useMemo(() => {
    const usedRows = rows.filter(isUsed);
    return {
      total: rows.length,
      wins: rows.filter((r) => r.kind === 'win').length,
      consolations: rows.filter((r) => r.kind === 'consolation').length,
      used: usedRows.length,
      discount: usedRows.reduce((s, r) => s + r.amount_cents, 0),
      suspicious: rows.filter((r) => r.sameIpCount > 1 || r.sameEmailCount > 1 || r.sameCustomerCount > 1)
        .length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (kind !== 'all' && r.kind !== kind) return false;
      if (used === 'used' && !isUsed(r)) return false;
      if (used === 'unused' && isUsed(r)) return false;
      if (!q) return true;
      const o = r.usedOrder || r.linkedOrder;
      return [r.code, r.email, r.ip, r.city, o?.client_name, o?.client_phone, o?.address, o?.public_code]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, kind, used, query]);

  const pill = (active: boolean) =>
    `rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
      active ? 'bg-primary text-black' : 'text-white/70 hover:bg-white/5 hover:text-white'
    }`;

  return (
    <div className="space-y-5">
      {/* Compteurs */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
        {[
          ['Parties', stats.total, 'text-white'],
          ['Gagnants -3 €', stats.wins, 'text-primary'],
          ['Consolations', stats.consolations, 'text-white'],
          ['Bons utilisés', stats.used, 'text-emerald-400'],
          ['Remises données', formatPrice(stats.discount), 'text-primary'],
          ['Suspects', stats.suspicious, stats.suspicious ? 'text-red-400' : 'text-white'],
        ].map(([label, value, color]) => (
          <div key={label as string} className="rounded-2xl border border-white/10 bg-surface-elevated p-4">
            <span className="text-[11px] uppercase tracking-wider text-text-muted">{label}</span>
            <p className={`mt-1 font-display text-2xl font-mono ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {storage === 'memory' && (
        <div className="flex gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Historique non persistant</p>
            <p className="mt-1 text-amber-200/80">
              La table <code>game_plays</code> n&apos;existe pas encore dans Supabase : les parties ne sont gardées
              que temporairement (et dans les logs Vercel « [GamePlay] »). Exécutez le fichier{' '}
              <code>supabase/migration_game_plays.sql</code> dans le SQL Editor de Supabase. Les bons déjà utilisés
              dans une commande apparaissent quand même ci-dessous.
              {storageError ? ` (${storageError})` : ''}
            </p>
          </div>
        </div>
      )}

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-surface-elevated p-1">
          {(['all', 'win', 'consolation'] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={pill(kind === k)}>
              {k === 'all' ? 'Tous' : k === 'win' ? 'Gagnants' : 'Consolation'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-surface-elevated p-1">
          {(['all', 'used', 'unused'] as const).map((u) => (
            <button key={u} onClick={() => setUsed(u)} className={pill(used === u)}>
              {u === 'all' ? 'Tous' : u === 'used' ? 'Utilisés' : 'Non utilisés'}
            </button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Code, e-mail, IP, ville, nom, téléphone…"
            className="w-full rounded-xl border border-white/10 bg-surface-elevated py-2 pl-9 pr-3 text-xs text-white placeholder:text-text-muted focus:border-primary/50 focus:outline-none"
          />
        </div>
        <button
          onClick={load}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs text-white/80 hover:bg-white/5"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Actualiser
        </button>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {/* Tableau */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-surface-elevated">
        <table className="w-full min-w-[1050px] text-left text-xs">
          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-text-muted">
            <tr>
              <th className="px-4 py-3">Heure (Paris)</th>
              <th className="px-4 py-3">Bon</th>
              <th className="px-4 py-3">E-mail</th>
              <th className="px-4 py-3">Connexion</th>
              <th className="px-4 py-3">Client identifié</th>
              <th className="px-4 py-3">Bon utilisé ?</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {filtered.map((r) => {
              const client = r.usedOrder || r.linkedOrder;
              const expired = Date.now() > new Date(r.expires_at).getTime();
              return (
                <tr key={r.code} className="align-top text-white/85 hover:bg-white/[0.02]">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="font-semibold text-white">{parisTime(r.played_at)}</span>
                    {r.source === 'order' && (
                      <span className="block text-[10px] text-text-muted">heure estimée (±10 min)</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        r.kind === 'win' ? 'bg-primary text-black' : 'bg-white/10 text-white/80'
                      }`}
                    >
                      {r.kind === 'win' ? 'GAGNANT' : 'CONSOLATION'} −{formatPrice(r.amount_cents)}
                    </span>
                    <span className="mt-1 block font-mono text-[11px] text-white/70">{r.code}</span>
                    <span className="block text-[10px] text-text-muted">
                      {expired ? 'expiré' : 'valable'} jusqu&apos;au {parisTime(r.expires_at)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {r.email ? (
                      <>
                        <a href={`mailto:${r.email}`} className="break-all text-[11px] text-white hover:text-primary">
                          {r.email}
                        </a>
                        {r.sameEmailCount > 1 && (
                          <span className="ml-1.5 rounded-full bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                            e-mail ×{r.sameEmailCount}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-text-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {r.ip ? (
                      <>
                        <span className="font-mono text-[11px]">{r.ip}</span>
                        {r.sameIpCount > 1 && (
                          <span className="ml-1.5 rounded-full bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                            IP ×{r.sameIpCount}
                          </span>
                        )}
                        {(r.city || r.postal_code) && (
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] text-text-muted">
                            <MapPin className="h-3 w-3" />
                            {[r.city, r.postal_code, r.region].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        <span className="block text-[10px] text-text-muted" title={r.user_agent || ''}>
                          {shortDevice(r.user_agent)}
                        </span>
                      </>
                    ) : (
                      <span className="text-text-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {client ? (
                      <>
                        <span className="font-semibold text-white">{client.client_name}</span>
                        {r.sameCustomerCount > 1 && (
                          <span className="ml-1.5 rounded-full bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                            client ×{r.sameCustomerCount}
                          </span>
                        )}
                        <a
                          href={`tel:${client.client_phone}`}
                          className="mt-0.5 flex items-center gap-1 text-[11px] text-primary"
                        >
                          <Phone className="h-3 w-3" />
                          {client.client_phone}
                        </a>
                        <span className="block text-[11px] text-text-muted">
                          {client.address}
                          {client.address_extra ? ` (${client.address_extra})` : ''}, {client.postal_code} {client.city}
                        </span>
                        {!r.usedOrder && r.linkedOrder && (
                          <span className="block text-[10px] text-text-muted">
                            via commande {r.linkedOrder.public_code} (même navigateur)
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-text-muted">Inconnu (pas encore commandé)</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {r.usedOrder ? (
                      <>
                        <span
                          className={`font-bold ${
                            r.usedOrder.status === 'cancelled' ? 'text-red-400 line-through' : 'text-emerald-400'
                          }`}
                        >
                          {r.usedOrder.public_code}
                        </span>
                        <span className="block text-[11px] text-text-muted">
                          {parisTime(r.usedOrder.created_at)} · {STATUS_LABEL[r.usedOrder.status] || r.usedOrder.status}
                        </span>
                        <span className="block text-[11px] text-text-muted">
                          total {formatPrice(r.usedOrder.total_cents)}
                        </span>
                      </>
                    ) : (
                      <span className="text-text-muted">Non</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!filtered.length && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-text-muted">
                  {loading ? 'Chargement…' : 'Aucune partie pour ces filtres.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
