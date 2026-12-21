import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { openDatabase } from './db.mjs';
import { createApp } from './app.mjs';
import { uploadByteLimit } from './utils.mjs';

try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }

const env = process.env;
const host = env.HOST || '127.0.0.1';
const port = Number(env.PORT || 4321);
if (env.NODE_ENV === 'production') {
  const required = ['DATA_ENCRYPTION_KEY','EMAIL_HASH_KEY','PUBLIC_BASE_URL','TURNSTILE_SECRET_KEY','TURNSTILE_SITE_KEY'];
  const missing = required.filter(name => !env[name]);
  if (missing.length) throw new Error(`Missing production configuration: ${missing.join(', ')}`);
  if (env.DEV_BYPASS_TURNSTILE === 'true') throw new Error('DEV_BYPASS_TURNSTILE must not be enabled in production.');
}

const db = openDatabase(env.DATABASE_PATH || './var/tes.sqlite');
const app = createApp({
  db,
  env,
  privateDir: resolve(env.PRIVATE_FILES_DIR || './var/private'),
  quarantineDir: resolve(env.QUARANTINE_DIR || './var/quarantine')
});
// Validate this once at startup so malformed configuration cannot disable the cap.
const maxBodyBytes = uploadByteLimit(env) + 2 * 1024 * 1024;

const server = createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method || 'GET';
    const headers = new Headers();
    for (const [key, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) headers.set(key, value.join(', '));
      else if (value !== undefined) headers.set(key, String(value));
    }
    // Never trust client-supplied forwarding headers unless a trusted reverse proxy is explicitly configured.
    if (env.TRUST_PROXY !== 'true') headers.set('x-real-ip', incoming.socket.remoteAddress || 'local');
    let body;
    if (!['GET','HEAD'].includes(method)) {
      const chunks = [];
      let total = 0;
      for await (const chunk of incoming) {
        total += chunk.length;
        if (total > maxBodyBytes) {
          outgoing.writeHead(413, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
          outgoing.end(JSON.stringify({error:'Request body is too large.'}), () => incoming.destroy());
          return;
        }
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
    }
    const proto = incoming.headers['x-forwarded-proto'] || (env.NODE_ENV === 'production' ? 'https' : 'http');
    const url = `${proto}://${incoming.headers.host || `${host}:${port}`}${incoming.url || '/'}`;
    const nonce = randomBytes(18).toString('base64');
    const requestHeaders = new Headers(headers);
    requestHeaders.set('x-tes-csp-nonce', nonce);
    const securedRequest = new Request(url, { method, headers: requestHeaders, body });
    const response = await app(securedRequest);
    outgoing.statusCode = response.status;
    for (const [key,value] of response.headers) outgoing.setHeader(key,value);
    outgoing.setHeader('x-content-type-options','nosniff');
    outgoing.setHeader('referrer-policy','strict-origin-when-cross-origin');
    outgoing.setHeader('permissions-policy','camera=(), microphone=(), geolocation=()');
    outgoing.setHeader('cross-origin-opener-policy','same-origin');
    outgoing.setHeader('cross-origin-resource-policy','same-origin');
    outgoing.setHeader('x-permitted-cross-domain-policies','none');
    const csp = [
      "default-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'",
      "img-src 'self'", "style-src 'self'", "font-src 'self'",
      `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`,
      "frame-src https://challenges.cloudflare.com", "connect-src 'self' https://challenges.cloudflare.com", "manifest-src 'self'",
    ];
    if (env.NODE_ENV === 'production') csp.push('upgrade-insecure-requests');
    outgoing.setHeader('content-security-policy', csp.join('; '));
    if (env.NODE_ENV === 'production') outgoing.setHeader('strict-transport-security','max-age=31536000; includeSubDomains');
    let responseBytes = Buffer.from(await response.arrayBuffer());
    if ((response.headers.get('content-type') || '').includes('text/html')) {
      const html = responseBytes.toString('utf8').replace(/<script type="application\/ld\+json">/g, `<script type="application/ld+json" nonce="${nonce}">`);
      responseBytes = Buffer.from(html);
    }
    if (method === 'HEAD') outgoing.end();
    else outgoing.end(responseBytes);
  } catch (error) {
    console.error(`[TES] request adapter failed: ${error.name || 'Error'}`);
    if (!outgoing.headersSent) outgoing.writeHead(500,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});
    outgoing.end('Internal server error.');
  }
});

server.listen(port,host,()=>{
  console.log(`The Essay Shelf is running at http://${host}:${port}`);
  console.log(`Environment: ${env.NODE_ENV || 'development'} · Database: ${resolve(env.DATABASE_PATH || './var/tes.sqlite')}`);
});

const shutdown = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGINT',shutdown);
process.on('SIGTERM',shutdown);
