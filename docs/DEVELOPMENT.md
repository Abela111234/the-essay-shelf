# Development guide

## Requirements

- Node.js 22.23.4 or newer (`.nvmrc` and `package.json` engines).
- npm with registry access for Astro, TypeScript, Cloudflare adapter and `cf` CLI dependencies.
- Python 3 for the local SQLite backup/restore scripts.

## Install and run the production-target Astro application locally

```bash
npm install
cp .env.example .env
cp .dev.vars.example .dev.vars
# Fill only local development values in ignored files.
npm run cf:d1:migrate:local
npm run cf:dev
```

`cf dev` selects the development mode and local D1 emulator. Do not point development at the production database. The local D1 emulator is separate from the Node reference adapter's SQLite file.

For local preview with the older Node/SQLite reference adapter:

```bash
npm run setup:reference
npm run seed:reference
npm run admin:create:reference
npm run dev:reference
```

It listens at `http://127.0.0.1:4321`; it is for development and regression tests only. Seed data is fictional.

## Staging mode

`npm run cf:dev:staging` explicitly selects staging, whose D1 binding is configured as remote. It must only be used after a staging D1 exists and its access has been explicitly authorized. Staging indexing is disabled. Staging secrets belong in `.dev.vars.staging` locally and in the separate staging Worker remotely.

## Source map

- `src/pages/` — Astro public routes and proxies to admin/API Worker endpoints.
- `src/layouts/SiteLayout.astro` — shared public shell, SEO metadata and `astro:assets` images.
- `src/components/` — reusable editorial components.
- `src/lib/d1.ts` — parameterized D1 read/data access for Astro-rendered pages.
- `src/middleware.ts` — per-response Web Crypto nonce and CSP/security headers.
- `worker/index.mjs` — Worker API/admin routes, D1 operations, Turnstile, outbox and request controls.
- `worker/access.mjs` — Cloudflare Access JWT and JWKS verification.
- `worker/crypto.mjs` — Web Crypto encryption, HMAC and key-ring handling.
- `database/cloudflare/migrations/` — production D1 migrations.
- `src/app.mjs`, `src/db.mjs`, `src/server.mjs`, `database/migrations/` — local reference adapter only.
- `public/css/site.css`, `public/js/site.js` — shared static presentation and small progressive enhancement.
- `src/assets/brand/` — approved TES WebP source assets optimized via Astro `Image`.

## Validation commands

```bash
npm test
npm run check:config
npm run audit:design
npm run audit:d1
npm run check
```

`npm run check` also invokes `astro check` and requires dependencies. `npm run cf:build` and `npm run cf:dev` require the installed Cloudflare toolchain. A passing Node test suite is not a substitute for Astro build, workerd execution or live staging checks.
