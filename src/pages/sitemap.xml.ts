import { env } from 'cloudflare:workers';

export const prerender = false;

const fixedPaths = ['/', '/essays', '/discover', '/about', '/guidelines', '/privacy', '/copyright', '/contact'];
function xml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

export async function GET(): Promise<Response> {
  const baseUrl = String(env.PUBLIC_BASE_URL || 'https://theessayshelf.org').replace(/\/$/, '');
  const indexable = env.PUBLIC_INDEXING_ENABLED === 'true';
  const result = indexable
    ? await env.DB.prepare(
        "SELECT slug,published_at FROM published_essays WHERE visibility='published' ORDER BY published_at DESC LIMIT 5000",
      ).all<{ slug: string; published_at: string | null }>()
    : { results: [] as { slug: string; published_at: string | null }[] };
  const staticUrls = fixedPaths.map((path) => `<url><loc>${xml(`${baseUrl}${path}`)}</loc></url>`);
  const essayUrls = result.results.map((row) => {
    const loc = `${baseUrl}/essays/${encodeURIComponent(row.slug)}`;
    const lastmod = row.published_at ? `<lastmod>${xml(new Date(row.published_at).toISOString().slice(0, 10))}</lastmod>` : '';
    return `<url><loc>${xml(loc)}</loc>${lastmod}</url>`;
  });
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...staticUrls, ...essayUrls].join('')}</urlset>`;
  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': indexable ? 'public, max-age=3600' : 'no-store',
      ...(indexable ? {} : { 'x-robots-tag': 'noindex, nofollow, noarchive' }),
    },
  });
}
