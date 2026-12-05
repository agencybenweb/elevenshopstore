/**
 * Relais des photos produits stockées dans Supabase Storage, mis en cache par Vercel.
 * Les noms de fichiers sont uniques (horodatés) : une photo ne change jamais, on la garde 1 an.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const BUCKETS = new Set(['product-images']);
const YEAR = 'public, max-age=31536000, immutable';

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (!SUPABASE_URL || !path?.length || !BUCKETS.has(path[0]) || path.some((p) => p === '..' || p === '.')) {
    return new Response('Not found', { status: 404 });
  }
  const upstream = await fetch(
    `${SUPABASE_URL}/storage/v1/object/public/${path.map(encodeURIComponent).join('/')}`,
    { cache: 'no-store' }
  ).catch(() => null);
  if (!upstream || !upstream.ok || !upstream.body) {
    return new Response('Not found', {
      status: upstream?.status === 404 || upstream?.status === 400 ? 404 : 502,
      headers: { 'Cache-Control': 'public, max-age=60' },
    });
  }
  const type = upstream.headers.get('content-type') || 'application/octet-stream';
  if (!type.startsWith('image/')) return new Response('Not found', { status: 404 });
  return new Response(upstream.body, {
    headers: {
      'Content-Type': type,
      'Cache-Control': YEAR,
      'CDN-Cache-Control': YEAR,
      'Vercel-CDN-Cache-Control': 'max-age=31536000',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
