import { env } from 'cloudflare:workers';
import worker from '../../../worker/index.mjs';

export const prerender = false;

async function proxy({ request, locals }: { request: Request; locals: App.Locals }): Promise<Response> {
  return worker.fetch(request, env, locals.cfContext);
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const OPTIONS = proxy;
