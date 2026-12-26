# The Essay Shelf

**Inspired by their stories.**

The Essay Shelf (TES) is a free, independent, student-led website where students can read authentic college application essays voluntarily shared by their authors. It is a small digital library—not an admissions consultancy, essay generator, ranking service, social network, paid membership or mobile application.

The approved hand-drawn bookshelf identity is preserved. The public site uses warm paper/ink, with restrained terracotta, marigold, rose, moss, teal and plum accents and a two-family editorial type system. Essays remain the centre of the experience.

## Current implementation

| Area | Implementation | State |
|---|---|---|
| Public pages | Astro 7.5 SSR; selected information pages prerendered | Implemented |
| Essay library | D1-backed search, category, university, country and year filters, pagination | Implemented; SQL integration-tested |
| Essay pages | Published-only route, reading layout, related essays, Article metadata | Implemented |
| Public writes | Named server-side schemas and action-bound Turnstile for submission, matching, contact and rights/removal | Implemented; real widget keys and WAF rules still require dashboard setup |
| Abuse protection | Native Workers rate-limit bindings on submission/matching plus D1 HMAC/IP backstops | Implemented; native counters are approximate and location-local; WAF configuration pending |
| Editorial dashboard | Cloudflare Access JWT + TES staff allowlist, roles, assignments, notes, approval/publish separation, removal, audit | Implemented; Access setup required |
| Database | Cloudflare D1 schema and migrations | Staging D1 provisioned and migrated; production D1 not provisioned |
| Email | Encrypted D1 outbox, five HTML/text templates, Resend adapter, retries and admin requeue | Implemented; provider credentials required |
| Anonymous essay matching | Editorial taxonomy, matching metadata, Workers AI / Vectorize bindings and public `/match` route | Runtime-gated at 40 published essays plus AI/Vectorize/Turnstile readiness; visitor text is transient and never stored by TES |
| Original document uploads | Disabled in production | Deliberately excluded until a real malware-scanning pipeline exists |

## Latest verified branch checks

The complete rebuild is in [PR #15](https://github.com/Abela111234/the-essay-shelf/pull/15). Latest verified Quality run [51883846636](https://github.com/Abela111234/the-essay-shelf/actions/runs/51883846636) passed: 75 tests, Cloudflare/config, design and SQL audits, Worker build and migrations 0001–0003 against a disposable local D1 emulator. The isolated Cloudflare PR preview build also passed. These are source/build checks, not Lighthouse or live Cloudflare service certification. This CI-only continuation did not deploy to staging or production.

## Architecture

The production site is an Astro application using `@astrojs/cloudflare` v15 and the Cloudflare `cf` CLI. Astro owns public page rendering and the request lifecycle. Public informational pages that do not depend on D1 are prerendered; data-dependent pages (home, browse, essay detail and sitemap) are server-rendered. Static CSS, JavaScript and optimized images are served as Cloudflare static assets. API and admin endpoints delegate to `worker/index.mjs`, which implements asynchronous D1 access, Access identity verification, Turnstile, authorization, editorial operations and the email outbox.

The Node/SQLite implementation (`src/server.mjs`, `src/app.mjs`, `src/db.mjs`) is retained as a local reference adapter and regression harness. It is not the production server. Node's built-in `node:sqlite` is experimental in the runtime used for local tests.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the request flow and boundaries. Dynamic HTML uses a nonce-based CSP; prerendered static pages use `public/_headers` because their requests bypass Astro middleware.

## Requirements

- Node.js **22.23.4 or newer** (see `.nvmrc` and `package.json`).
- npm.
- Python 3 for the local SQLite backup/restore utilities.
- For Cloudflare build/dev: install dependencies in a network-connected environment. Exact direct dependencies are pinned in `package.json`.

GitHub Actions verifies the pinned Node 22.23.4 environment with `npm install`, `npm run check`, `npm run cf:build` and a fresh local D1-emulator migration check. These CI checks do not create or access remote Cloudflare resources. The feature branch's latest CI status is linked from its pull request.

## Run the local reference website

```bash
npm run setup:reference
npm run seed:reference       # creates three fictional preview essays
npm run admin:create:reference
npm run dev:reference        # http://127.0.0.1:4321
```

This local adapter is for development and QA only. It has a separate SQLite database and local secrets in `.env`; never expose it as the public site.

## Cloudflare development

Install dependencies in a network-connected environment, then:

```bash
npm install
cp .dev.vars.example .dev.vars
cp .env.example .env
```

Fill `.dev.vars` with local test secrets (the example contains placeholders only). Generate local keys with:

```bash
openssl rand -base64 32   # DATA_ENCRYPTION_KEY (32 random bytes)
openssl rand -hex 32      # EMAIL_HASH_KEY (32 random bytes)
```

Set `TES_DEVELOPMENT_D1_DATABASE_ID` in the ignored `.env` to a UUID reserved for the local D1 emulator, then run:

```bash
npm run cf:d1:migrate:local
npm run cf:dev
```

`cf dev` uses the `development` mode and a local D1 emulator. `cf dev --mode staging` is different: the staging D1 binding is explicitly configured as remote, and must only be used after a staging database exists and the user authorizes that access.

## Checks

```bash
npm test
npm run check:config
npm run audit:design
npm run audit:d1
```

`npm run check` additionally runs `astro check`, which requires the pinned npm dependencies to be installed. The design audit enforces the modular type scale, two font tokens, spacing rhythm, reduced motion and Astro image conventions. The D1 audit rejects interpolated SQL fragments and checks parameter-binding helpers. Worker tests execute the production migration SQL through a D1-compatible SQLite harness and mock Access/JWKS, Turnstile and Resend requests. These tests do **not** replace `cf build`, local `workerd` execution or a real Cloudflare staging test.

## Production secrets

Do not put secret values in `cloudflare.config.ts`, tracked `.env` files, browser code or source. In a configured Cloudflare account, set them interactively using the current `cf` CLI equivalent of `wrangler secret put`:

```bash
cf workers secrets update DATA_ENCRYPTION_KEY --worker the-essay-shelf
cf workers secrets update EMAIL_HASH_KEY --worker the-essay-shelf
cf workers secrets update TURNSTILE_SECRET_KEY --worker the-essay-shelf
cf workers secrets update RESEND_API_KEY --worker the-essay-shelf
cf workers secrets update BOOTSTRAP_ADMIN_EMAIL --worker the-essay-shelf
```

Use `the-essay-shelf-staging` for staging credentials. Do not copy production credentials into staging. Remove `BOOTSTRAP_ADMIN_EMAIL` after the first administrator has been bootstrapped.

## First-release file policy

The production contribution endpoint accepts essay text only. It rejects original-document uploads because this repository does not yet contain a production malware-scanning service or R2 quarantine/retrieval integration. The Node reference adapter has local quarantine/ClamAV code, but that is not a production malware scanning guarantee. Keep uploads disabled until a private R2 bucket, scanner, quarantine transition, authorized download, deletion and retention tests are implemented and verified.

## Deployment boundary

The isolated staging D1 database (`tes-staging`) and Vectorize index (`tes-essay-matching-staging`) are provisioned, and staging D1 migrations 0001–0003 have been applied. The staging Worker is deployed at [the staging workers.dev URL](https://the-essay-shelf-staging.abelsamuel835.workers.dev). Background embedding is enabled in staging; public indexing and reader matching remain disabled. The first deployment output exposed a placeholder `PUBLIC_BASE_URL`; the feature branch now defaults to the deployed Worker origin. A live POST smoke test subsequently reached the expected matching-disabled 503 response, confirming same-origin API validation passed. Live AI/Vectorize execution and the staging acceptance matrix still require verification. No production D1 database/index, production deployment, custom domain, DNS change or production secret has been created or changed. Do not run production resource creation, secret upload or deployment commands without explicit authorization.

Read the release status, known issues and deployment runbook before activation:

- [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md)
- [`docs/REBUILD_ACCEPTANCE.md`](docs/REBUILD_ACCEPTANCE.md) — line-by-line scorecard for the latest design/security/performance brief.
- [`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md)
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- [`docs/HANDOFF.md`](docs/HANDOFF.md)

## Anonymous essay matching

The reader route, navigation gate and Worker endpoint use the same request-time 40-published-essay threshold. They also require the relevant Workers AI, Vectorize and Turnstile configuration. The reader receives at most five related published essays, and each vector result is rechecked against D1 for current `published` visibility and `embedded` status. The exact live D1 corpus count was not queried during the latest CI-only rebuild; do not treat the feature as open until the deployed environment meets all gates.

The embedding pipeline uses `@cf/baai/bge-base-en-v1.5` (768 dimensions, cosine). The configured Vectorize indexes are `tes-essay-matching-staging` and `tes-essay-matching-production`; indexed metadata fields are `background_category`, `primary_theme` and `visibility`. Visitor descriptions are embedded and queried once, then discarded. TES does not persist or application-log the description and does not cache it in browser storage.

The latest source/build verification does not prove live Workers AI/Vectorize behavior, real Turnstile verification, Lighthouse scores or browser accessibility. See [`docs/REBUILD_ACCEPTANCE.md`](docs/REBUILD_ACCEPTANCE.md) for the full acceptance report and owner-side tasks.
