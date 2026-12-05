import { NextRequest, NextResponse } from 'next/server';
import { validateAdminRequest } from '@/lib/admin-auth';
import { sendTelegramCustomOrder } from '@/lib/telegram';

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** POST /api/admin/custom-order — envoie une commande écrite à la main dans le groupe Telegram */
export async function POST(req: NextRequest) {
  if (!validateAdminRequest(req)) {
    return NextResponse.json({ error: 'Accès non autorisé' }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }
  const text = clean(body.text, 3000);
  if (text.length < 2) {
    return NextResponse.json({ error: 'Écris la commande avant de l’envoyer' }, { status: 400 });
  }
  const result = await sendTelegramCustomOrder({
    text,
    clientName: clean(body.clientName, 80) || undefined,
    phone: clean(body.phone, 30) || undefined,
    address: clean(body.address, 200) || undefined,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error || 'Envoi impossible' }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
