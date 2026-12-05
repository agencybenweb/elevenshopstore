'use client';

import { useState } from 'react';
import { ChevronDown, Loader2, Send } from 'lucide-react';

/** Bloc admin : écrire une commande à la main et l'envoyer dans le groupe Telegram */
export default function CustomOrderSender({
  getAuthHeaders,
  onToast,
}: {
  getAuthHeaders: (extra?: Record<string, string>) => Record<string, string>;
  onToast: (text: string, type?: 'success' | 'error') => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (text.trim().length < 2 || sending) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/custom-order', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ text, clientName, phone, address }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Envoi impossible');
      onToast('Commande envoyée sur Telegram');
      setText('');
      setClientName('');
      setPhone('');
      setAddress('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Envoi impossible', 'error');
    } finally {
      setSending(false);
    }
  };

  const input =
    'w-full rounded-xl border border-white/10 bg-surface px-3 py-2 text-sm text-white placeholder:text-white/35 focus:border-primary focus:outline-none';

  return (
    <div className="rounded-2xl border border-white/10 bg-surface-elevated">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-white">
          <Send className="h-4 w-4 text-primary" />
          Commande personnalisée → Telegram
        </span>
        <ChevronDown className={`h-4 w-4 text-white/60 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-white/10 px-4 pb-4 pt-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            maxLength={3000}
            placeholder={'Ex : 2 Monster Ultra, 1 Takis Blue Heat, 1 paquet de Haribo\nLivraison vers 23 h, paiement en espèces'}
            className={`${input} resize-y`}
          />
          <div className="grid gap-2 sm:grid-cols-3">
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} maxLength={80} placeholder="Nom (optionnel)" className={input} />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} inputMode="tel" placeholder="Téléphone (optionnel)" className={input} />
            <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="Adresse (optionnel)" className={input} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-white/50">Le message part dans le groupe Telegram des commandes.</p>
            <button
              type="button"
              onClick={send}
              disabled={sending || text.trim().length < 2}
              className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-black transition-opacity disabled:opacity-40"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Envoyer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
