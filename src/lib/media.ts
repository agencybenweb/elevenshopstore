/**
 * Photos produits : au lieu de charger les images directement depuis Supabase Storage
 * (trafic compté dans le quota Supabase), on passe par /media/… sur notre domaine.
 * Vercel garde chaque photo en cache : Supabase n'est sollicité qu'une fois par photo.
 */
const SUPABASE_PUBLIC = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/(.+)$/i;

export function mediaSrc<T extends string | null | undefined>(url: T): T | string {
  if (!url) return url;
  const m = SUPABASE_PUBLIC.exec(url);
  return m ? `/media/${m[1]}` : url;
}
