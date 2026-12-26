# Staging and production deployment runbook

> **26 December 2026 status addendum:** The full rebuild is in [PR #15](https://github.com/Abela111234/the-essay-shelf/pull/15). Its Cloudflare preview and CI build passed, but the PR has not been promoted to the existing staging Worker or production. This continuation used local development bindings and a disposable local D1 emulator only. The staging deployment snapshot in the historical section below is dated 24 December and was not re-verified in this pass. The reader matching gate in the current branch is 40 published essays plus AI/Vectorize/Turnstile readiness; older references to an 18-essay gate or a manual `ESSAY_MATCHING_ENABLED` flag do not describe PR #15.

## Boundary

Stage A does not create remote resources, upload secrets, modify public DNS, purchase a domain or deploy. This runbook is preparation only. Obtain explicit authorization before any remote resource creation, billing action or deployment.

## Local prerequisites

- Node.js 22.23.4 or newer (`.nvmrc`).
- npm dependencies installed from a network-connected environment.
- Cloudflare `cf` CLI 1.4.0 (pinned in `package.json`). This project uses `cloudflare.config.ts`, not a Wrangler config.
- A separate `.env` for local/production CLI configuration and `.dev.vars` for local Worker secrets. Both are ignored by Git. The existing staging D1 UUID is preconfigured as a non-secret resource identifier in `cloudflare.config.ts`.

```bash
npm install
cp .env.example .env
cp .dev.vars.example .dev.vars
```

Create a UUID for the local D1 emulator (no remote database is created):

```bash
node -e "console.log(crypto.randomUUID())"
```

Set it as `TES_DEVELOPMENT_D1_DATABASE_ID` in `.env`. Then:

```bash
npm run cf:d1:migrate:local
npm run cf:dev
```

`cf dev` defaults to the `development` mode. That mode has a local D1 binding (`dev.remote: false`) and `PUBLIC_INDEXING_ENABLED=false`. The non-production robots endpoint blocks crawling. The application must still not contain real contributor data in the development database.

## Environment modes

`cloudflare.config.ts` makes three complete, intentionally distinct configurations:

| Mode | Worker | D1 | Indexing | Local `cf dev` behavior |
|---|---|---|---|---|
| development | `the-essay-shelf-development` | `tes-development` | disabled | local D1 emulator |
| staging | `the-essay-shelf-staging` | `tes-staging` | disabled | remote staging only when explicitly run with `--mode staging` |
| production | `the-essay-shelf` | `tes-production` | enabled | default `cf dev` does not attach to production DB |

The development and production D1 UUIDs are supplied through ignored `.env` as `TES_DEVELOPMENT_D1_DATABASE_ID` and `TES_PRODUCTION_D1_DATABASE_ID`. The already-created staging D1 database (`tes-staging`) is preconfigured in `cloudflare.config.ts`; `TES_STAGING_D1_DATABASE_ID` can override that default when intentionally replacing the staging database. Database identifiers are resource locators, not credentials.

## Staging activation (Stage B only)

1. Create or select the Cloudflare account. Set account access, billing limits and recovery contacts.
2. Use the existing remote staging D1 database `tes-staging` (UUID is preconfigured in `cloudflare.config.ts`). Do **not** create a duplicate. Only if intentionally replacing it, create a new database and override `TES_STAGING_D1_DATABASE_ID` in ignored `.env`.
3. Apply any pending migrations with `npm run cf:d1:migrate:staging`. The script asks you to type `tes-staging` before modifying the remote database. Migrations `0001` through `0003` were successfully applied on 2026-12-24.
4. Create a staging Turnstile widget for the exact staging hostname. Configure public `TURNSTILE_SITE_KEY` and private `TURNSTILE_SECRET_KEY` for the staging Worker. The widget actions are `tes_contribute`, `tes_match`, `tes_contact` and `tes_removal`; the Worker checks both the verified hostname and the expected action.
5. Create a Cloudflare Access application for `/admin*` and `/api/admin/*` on the staging hostname. Require MFA where available. Set `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` for staging.
6. Configure the staging `PUBLIC_BASE_URL` and `EMAIL_FROM`. Keep indexing disabled in the staging configuration. Use a non-production sender/provider key or disable email until intentionally tested.
7. Build/deploy only after explicit authorization:

```bash
npm run cf:deploy:staging
```

8. Run the staging acceptance matrix below. Do not move production secrets or contributor records into staging.

## Production activation (separate authorization)

1. Confirm ownership and price of `theessayshelf.org`; confirm renewal and payment route before purchase.
2. Configure `PUBLIC_BASE_URL=https://theessayshelf.org` and production indexing flag in the production mode. The committed config defaults to this URL and indexes only in production mode.
3. Create the remote production D1 database using `npm run cf:d1:create:production`, then store its returned UUID in ignored `.env` as `TES_PRODUCTION_D1_DATABASE_ID`.
4. Inspect and apply the production migration only after the target UUID is confirmed: `npm run cf:d1:migrate:production`. The script requires typing `tes-production`.
5. Create production Access app, Turnstile widget and verified Resend sender domain for the actual hostname. Keep these distinct from staging.
6. Set the public configuration values (`PUBLIC_BASE_URL`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `TURNSTILE_SITE_KEY`, `EMAIL_FROM`) in the production environment.
7. Add Worker secrets interactively; never paste them into `cloudflare.config.ts` or tracked files:

```bash
cf workers secrets update DATA_ENCRYPTION_KEY --worker the-essay-shelf
cf workers secrets update EMAIL_HASH_KEY --worker the-essay-shelf
cf workers secrets update TURNSTILE_SECRET_KEY --worker the-essay-shelf
cf workers secrets update RESEND_API_KEY --worker the-essay-shelf
cf workers secrets update BOOTSTRAP_ADMIN_EMAIL --worker the-essay-shelf
```

8. Verify D1 migrations and production Worker configuration. Run `npm run cf:deploy` only after the staging result is approved and the user explicitly authorizes deployment.
9. Bootstrap the first admin with the temporary Access allow rule and `BOOTSTRAP_ADMIN_EMAIL`; remove that secret and narrow the Access allow policy once the first active administrator is created.
10. Verify sender SPF/DKIM and add DMARC only after sender alignment is confirmed. Monitor delivery failures and outbox retries.

## Public abuse protection and Cloudflare dashboard steps

The Worker config defines separate native Workers Rate Limiting bindings:
- submissions: 3 requests per 60 seconds per IP and Cloudflare location;
- matching: 6 requests per 60 seconds per IP and Cloudflare location.

The bindings use stable namespaces and a host/action/IP key. Cloudflare's native limiter is approximate and location-local by default; do not describe it as one globally exact counter. D1 keyed-IP counters remain a second backstop (3 submissions/hour and 12 matching requests/15 minutes). A native binding error fails closed in staging/production. The Worker also checks the Turnstile Siteverify response server-side for the expected action before accepting the relevant write or invoking matching AI.

The following actions still belong in the Cloudflare dashboard and are not completed by a repository commit:
1. Create separate Turnstile widgets for the exact production and staging hostnames. Use the four action names above and copy each site's public sitekey and private secret into the matching Worker environment.
2. Set `TURNSTILE_SITE_KEY` as a plain-text Worker variable and `TURNSTILE_SECRET_KEY` as a Worker secret in both environments. Never commit the secret.
3. Add dashboard WAF/Rate Limiting rules for `/api/submissions`, `/api/match`, `/api/contact` and `/api/removal-requests`. These edge rules complement the native Worker binding and D1 backstop; set thresholds to fit the account's traffic and Turnstile behavior.
4. Test valid/invalid tokens, wrong action/hostname, replayed tokens and rate-limit responses on staging before enabling any production write flow.

## CSP and Turnstile

The site emits a restrictive CSP. Dynamic HTML receives the per-response nonce policy in Astro middleware/Worker; prerendered pages use `public/_headers` because static asset responses do not execute middleware. Keep both policies aligned. The only non-self script/frame/connect allowance is `https://challenges.cloudflare.com`, required for the Turnstile widget and Siteverify flow. Do not add wildcard sources or `unsafe-inline`/`unsafe-eval`. Any new external dependency must be added deliberately and justified; re-run the security and browser checks after changing the policy.

## Staging acceptance matrix

- Reader: homepage, filters (including university), pagination, essay reading and related essay links.
- SEO: staging `robots.txt` says `Disallow: /`; staging sitemap is empty/noindex; production only lists published public essays.
- Visibility: unpublished and withdrawn essays do not appear in search, sitemap or direct public routes.
- Contributor: valid text submission, invalid Turnstile, replay token, wrong hostname/action, wrong Origin, rate limit and same idempotency retry.
- Privacy: contributor email, prompts, notes and private submission text are absent from public page/API data.
- Staff: Access allow/deny, first bootstrap once, invalid JWT, role mapping, reviewer assigned-only queue, no reviewer private email, editor approval/publish/unpublish, admin team/audit/requeue.
- Removal: request, `removal_requested`, decline restoration and completion unpublish.
- Mail: queued vs sent status, Resend success, retryable and permanent errors, idempotency on ambiguous retry.
- Security: strict CSP response headers, XSS rendering, exact Origin/CSRF, body cap, security headers and no private records in logs.
- Operations: D1 export/restore into a separate database, row-count check, key recovery procedure, backup hash/integrity validation.
- Performance: Lighthouse mobile/desktop and field vitals; LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1 at p75.
- Responsive: viewport checks at 320, 375, 768, 1024 and 1440 px; keyboard and assistive technology review.

## D1 backup and restore

Use Cloudflare's current D1 export tooling and Time Travel as documented in `BACKUPS_AND_RECOVERY.md`. Do not overwrite a live database to test restoration. Restore into an isolated database first and verify schema, foreign keys, row counts and public/private visibility before changing any production resource.

## Rollback

1. If submissions are misbehaving, disable public write access at the Worker/Access/config boundary while preserving read access if safe.
2. Deploy the last known-good Worker version using the CLI's documented rollback/version mechanism.
3. Use D1 Time Travel or a tested export only after restoring into a separate target and verifying it.
4. Re-run health, public read, Access authorization, submission, outbox and removal tests.
5. Keep prior encryption keys until every record encrypted with them is migrated or deleted.

## Current status

The staging D1 database (`tes-staging`) and Vectorize index (`tes-essay-matching-staging`) have been created. Staging D1 migrations `0001`–`0003` were applied successfully on 2026-12-24. The staging Worker (`the-essay-shelf-staging`) was successfully deployed on 2026-12-24 at https://the-essay-shelf-staging.abelsamuel835.workers.dev (deployed version `f5ec839f-24b0-4efe-a639-5f3dd5b3ed88`). Its deployment output confirms D1, AI, Vectorize, Images, Assets and a staging Session KV binding. `ESSAY_EMBEDDING_ENABLED=true`, while `ESSAY_MATCHING_ENABLED=false` and `PUBLIC_INDEXING_ENABLED=false`. The five-minute scheduled trigger is configured, but successful live AI embedding and Vectorize reads/writes have not yet been confirmed. The deployment output still showed placeholder Access and Turnstile configuration; protected staff workflows and contributor submissions therefore remain unverified. The deployed staging Worker now serves `/match` successfully (HTTP 200) with the correct closed/noindex state; `/healthz` returns HTTP 200, `robots.txt` returns HTTP 200 with `Disallow: /`, and same-origin `POST /api/match` returns the expected feature-disabled HTTP 503 (origin validation passed). No production database/index, production deployment, custom domain, DNS record, or production secret has been created or changed. `Lighthouse` and real Core Web Vitals have not been measured.
