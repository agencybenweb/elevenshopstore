/**
 * Tags techniques stockés dans `orders.notes` (sans colonne dédiée en base) :
 *  - [ARRIVED]                  → le livreur est arrivé
 *  - [PROMO:JEU-XXXX-...:300]   → bon du jeu appliqué (montant en centimes)
 * Utilisable côté client et serveur.
 */
const PROMO_RE = /\[PROMO:([A-Z0-9-]+):(\d+)\]/;

export function getOrderPromo(notes?: string | null): { code: string; amountCents: number } | null {
  const m = PROMO_RE.exec(notes || '');
  return m ? { code: m[1], amountCents: parseInt(m[2], 10) } : null;
}

/** Remarque du client, sans les tags techniques */
export function cleanOrderNotes(notes?: string | null): string {
  return (notes || '')
    .replace('[ARRIVED]', '')
    .replace(new RegExp(PROMO_RE.source, 'g'), '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}
