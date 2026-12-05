/**
 * Adresse e-mail obligatoire pour jouer (une partie par adresse).
 * Côté serveur uniquement (vérification DNS du domaine).
 */
import { resolveMx } from 'dns/promises';

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

// Adresses jetables les plus courantes (FR + international)
const DISPOSABLE = new Set([
  'yopmail.com', 'yopmail.fr', 'yopmail.net', 'cool.fr.nf', 'jetable.fr.nf', 'courriel.fr.nf',
  'moncourrier.fr.nf', 'monemail.fr.nf', 'monmail.fr.nf', 'jetable.org', 'mailinator.com',
  'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', 'grr.la', '10minutemail.com',
  'temp-mail.org', 'tempmail.com', 'tempmail.plus', 'tmpmail.org', 'trashmail.com', 'getnada.com',
  'maildrop.cc', 'dispostable.com', 'throwawaymail.com', 'mohmal.com', 'minuteinbox.com',
  'emailondeck.com', 'fakeinbox.com', 'mail.tm', 'mytemp.email', 'burnermail.io', 'spamgourmet.com',
  'moakt.com', 'tempr.email', 'discard.email', 'mailnesia.com', 'crazymailing.com', 'mailpoof.com',
  'tempmailo.com', 'internxt.com', 'byom.de', 'trash-mail.com', 'wegwerfmail.de', 'spambox.us',
]);

export type EmailCheck = { ok: true; email: string; key: string } | { ok: false; error: string };

/**
 * Clé d'unicité : minuscules, sans "+alias", et sans points pour Gmail
 * (jean.dupont+1@gmail.com = jeandupont@gmail.com).
 */
export function emailKey(email: string): string {
  const [local0, domain0] = email.trim().toLowerCase().split('@');
  let local = (local0 || '').split('+')[0];
  let domain = domain0 || '';
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

async function domainAcceptsMail(domain: string): Promise<boolean> {
  try {
    const mx = await Promise.race([
      resolveMx(domain),
      new Promise<null>((r) => setTimeout(() => r(null), 2500)),
    ]);
    return mx === null || mx.length > 0; // délai dépassé → on laisse passer
  } catch (err) {
    const code = (err as { code?: string }).code;
    // Domaine inexistant ou sans serveur mail → refus ; autre erreur DNS → on laisse passer
    return !(code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ESERVFAIL');
  }
}

export async function checkGameEmail(input: unknown): Promise<EmailCheck> {
  const email = String(input ?? '').trim().toLowerCase();
  if (!email) return { ok: false, error: 'Entrez votre adresse e-mail pour jouer.' };
  if (email.length > 120 || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'Adresse e-mail invalide.' };
  }
  const domain = email.split('@')[1];
  if (DISPOSABLE.has(domain)) {
    return { ok: false, error: 'Les adresses e-mail jetables ne sont pas acceptées.' };
  }
  if (!(await domainAcceptsMail(domain))) {
    return { ok: false, error: "Cette adresse e-mail n'existe pas (vérifiez l'orthographe)." };
  }
  return { ok: true, email, key: emailKey(email) };
}
