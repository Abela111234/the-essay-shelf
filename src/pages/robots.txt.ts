import { env } from 'cloudflare:workers';

export const prerender = false;

export function GET(): Response {
  const baseUrl = String(env.PUBLIC_BASE_URL || 'https://theessayshelf.org').replace(/\/$/, '');
  const indexable = env.PUBLIC_INDEXING_ENABLED === 'true';
  const body = indexable
    ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api\nSitemap: ${baseUrl}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n';
  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      ...(indexable ? {} : { 'x-robots-tag': 'noindex, nofollow, noarchive' }),
    },
  });
}
