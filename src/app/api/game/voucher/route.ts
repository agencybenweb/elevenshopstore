import { NextRequest, NextResponse } from 'next/server';
import { validateVoucher } from '@/lib/game';

// Vérifie un code promo saisi à la commande (affichage de la réduction avant validation)
const ipChecks = new Map<string, number[]>();

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || '127.0.0.1';
  const now = Date.now();
  const recent = (ipChecks.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 15) {
    return NextResponse.json({ error: 'Trop de tentatives, patientez une minute.' }, { status: 429 });
  }
  recent.push(now);
  ipChecks.set(ip, recent);

  const body = await req.json().catch(() => ({}));
  const code = String(body?.code || '').slice(0, 40);
  const check = await validateVoucher(code);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  return NextResponse.json({ voucher: check.voucher });
}
