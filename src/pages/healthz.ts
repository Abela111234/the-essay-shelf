import { env } from 'cloudflare:workers';

export const prerender = false;

export async function GET(): Promise<Response> {
  try {
    await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    return Response.json({ ok: true, service: 'the-essay-shelf' }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ ok: false, service: 'the-essay-shelf' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
