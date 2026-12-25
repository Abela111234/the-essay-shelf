import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

async function reservePort() {
  const socket = createNetServer();
  await new Promise((resolveListen, reject) => {
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', resolveListen);
  });
  const { port } = socket.address();
  await new Promise((resolveClose, reject) => socket.close(error => error ? reject(error) : resolveClose()));
  return port;
}

test('standalone HTTP server responds with pages, SEO endpoints and baseline security headers', async t => {
  const workspace = mkdtempSync(join(tmpdir(), 'tes-http-'));
  const port = await reservePort();
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [resolve('src/server.mjs')], {
    cwd: workspace,
    env: {
      PATH: process.env.PATH || '',
      HOME: process.env.HOME || workspace,
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: String(port),
      DATABASE_PATH: join(workspace, 'data', 'tes.sqlite'),
      PRIVATE_FILES_DIR: join(workspace, 'data', 'private'),
      QUARANTINE_DIR: join(workspace, 'data', 'quarantine'),
      PUBLIC_BASE_URL: origin,
      DATA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      EMAIL_HASH_KEY: randomBytes(48).toString('base64url'),
      DEV_BYPASS_TURNSTILE: 'true',
      MAX_UPLOAD_BYTES: String(1024 * 1024)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk; });

  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await Promise.race([
        new Promise(resolveExit => child.once('exit', resolveExit)),
        delay(1500)
      ]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
    rmSync(workspace, { recursive: true, force: true });
  });

  let health;
  // The Node reference server runs alongside the complete suite in CI.
  // Give process scheduling and SQLite's first-run initialization a little
  // more room than the original five-second local-only budget.
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (child.exitCode !== null) assert.fail(`HTTP server exited before becoming ready. Output: ${output}`);
    try {
      health = await fetch(`${origin}/healthz`, { signal: AbortSignal.timeout(250) });
      break;
    } catch {
      await delay(100);
    }
  }
  assert.ok(health, `HTTP server did not become ready. Output: ${output}`);
  assert.equal(health.status, 200, `Health response failed. Server output: ${output}`);
  assert.deepEqual(await health.json(), { ok: true, service: 'the-essay-shelf', status: 'local' });
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(health.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);

  const routes = [
    '/', '/essays', '/contribute', '/about', '/guidelines', '/privacy',
    '/copyright', '/contact', '/sitemap.xml', '/robots.txt', '/admin/login',
    '/css/site.css', '/js/site.js', '/brand/the-essay-shelf-logo.webp',
    '/brand/tes-bookshelf-emblem.webp'
  ];
  for (const route of routes) {
    const response = await fetch(`${origin}${route}`);
    assert.equal(response.status, 200, `${route} should return HTTP 200. Server output: ${output}`);
    if (route === '/') {
      const html = await response.text();
      const csp = response.headers.get('content-security-policy') || '';
      assert.match(csp, /default-src 'none'/);
      assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
      const nonce = csp.match(/script-src[^;]*'nonce-([^']+)'/)?.[1];
      assert.ok(nonce);
      assert.ok(html.includes(`<script type="application/ld+json" nonce="${nonce}">`), 'JSON-LD script must carry the CSP nonce.');
    } else if (route === '/admin/login') {
      assert.match(response.headers.get('cache-control') || '', /no-store/);
      assert.match(response.headers.get('set-cookie') || '', /tes_login_csrf=/);
      assert.match(await response.text(), /name="csrf"/);
    } else if (route === '/sitemap.xml') {
      assert.match(response.headers.get('content-type') || '', /application\/xml/);
      assert.match(await response.text(), new RegExp(origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    } else if (route === '/robots.txt') {
      const body = await response.text();
      assert.match(body, /Disallow: \/admin/);
      assert.match(body, /Sitemap:/);
    } else if (route.endsWith('.webp')) {
      assert.match(response.headers.get('content-type') || '', /image\/webp/);
    }
  }

  const unauthenticatedAdmin = await fetch(`${origin}/admin`, { redirect: 'manual' });
  assert.equal(unauthenticatedAdmin.status, 303);
  assert.equal(unauthenticatedAdmin.headers.get('location'), '/admin/login');

  const missing = await fetch(`${origin}/essays/not-a-real-public-essay`);
  assert.equal(missing.status, 404);
});
