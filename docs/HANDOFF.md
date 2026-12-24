# Restart handoff

## Current continuation checkpoint — 2026-12-24

This section supersedes any older staging-deployment status below.

- Active branch: `feature/anonymous-essay-matching`.
- Open draft PR: [#11 — Build the foundations for anonymous essay matching](https://github.com/Abela111234/the-essay-shelf/pull/11). Keep it draft/open until staging verification is complete; do not merge or deploy production.
- Staging D1: `tes-staging`, UUID `b1c41bcd-9cac-4096-850a-6de6a8c613f4`; migrations `0001`–`0003` were successfully applied on 2026-12-24.
- Staging Vectorize index: `tes-essay-matching-staging`, 768 dimensions, cosine metric.
- Staging Worker: `the-essay-shelf-staging`, deployed at https://the-essay-shelf-staging.abelsamuel835.workers.dev. The successful deployment version reported by the CLI was `f5ec839f-24b0-4efe-a639-5f3dd5b3ed88`.
- The deploy output showed D1, AI, Vectorize, Images and Assets bindings, plus an automatically provisioned staging Session KV. It also showed `ESSAY_EMBEDDING_ENABLED=true`, `ESSAY_MATCHING_ENABLED=false`, and `PUBLIC_INDEXING_ENABLED=false`. The five-minute scheduled trigger is configured, but no successful live AI embedding or Vectorize query has yet been confirmed.
- The original deploy output exposed `PUBLIC_BASE_URL=https://staging.example.invalid`, which looked inconsistent with the staging hostname. The feature branch now defaults it to the actual staging Worker origin and adds a `check-config` guard. The live smoke test's `POST /api/match` returned the expected matching-disabled HTTP 503 rather than an origin-validation 403, confirming same-origin validation passed on the tested deployment.
- Smoke tests against the currently deployed Worker returned `/healthz` HTTP 200, `/robots.txt` HTTP 200 with `Disallow: /`, and `POST /api/match` HTTP 503 with the expected matching-disabled message. Origin validation therefore passed.
- The same smoke test found `/match` returned HTTP 404. Root cause: the Worker/legacy renderer had matching-page logic, but the production Astro app had no `src/pages/match.astro`; the request fell through to Astro's 404 page. The missing Astro page is now added, gated by the matching flag, bindings and 18-indexed-essay threshold. The main navigation now links to it, and its canonical/social URL comes from the active environment. These route/navigation fixes are committed but **not yet deployed**.
- Staging Access domain/audience and Turnstile site key were still placeholders in the deploy output. Do not treat staff authentication or contributor submissions as configured.
- No production D1, Vectorize index, Worker deployment, custom domain, DNS change or production secret was created or changed.

### Immediate continuation

In the existing Codespace/workspace, first pull the feature-branch commits and redeploy only staging:

```bash
git pull --ff-only
npm run check:config
npm run test
npm run cf:deploy:staging
```

Then smoke-test from that same terminal:

```bash
curl -i https://the-essay-shelf-staging.abelsamuel835.workers.dev/healthz
curl -i https://the-essay-shelf-staging.abelsamuel835.workers.dev/robots.txt
curl -i https://the-essay-shelf-staging.abelsamuel835.workers.dev/match
curl -i -X POST https://the-essay-shelf-staging.abelsamuel835.workers.dev/api/match \
  -H 'Origin: https://the-essay-shelf-staging.abelsamuel835.workers.dev' \
  -H 'Content-Type: application/json' \
  --data '{"description":"I enjoy mathematics, community projects and learning through difficult problems."}'
```

Expected while matching is intentionally disabled: `/healthz` returns HTTP 200 with `ok: true`; `/robots.txt` contains `Disallow: /`; `/match` loads an unavailable/collection-growing state; the POST reaches the feature gate and returns HTTP 503 saying matching is being prepared. A 403 from that POST means the Origin/base-URL mismatch remains. Do not enable matching just to make this smoke test pass.

After smoke tests, inspect the staging D1 counts and embedding states, confirm at least 18 published essays have successfully embedded, and verify an actual Workers AI/Vectorize query. Only then consider a separate, deliberate staging enablement of `ESSAY_MATCHING_ENABLED=true`. Keep public indexing disabled. Production work requires separate explicit authorization.

## Workspace

Current project root: `/mnt/data/tes-rebuild/the-essay-shelf`. This path is session-specific; use the delivered source archive if the working directory is not mounted in a future session.

## Product

The Essay Shelf (TES) is a free student-led essay-publishing **website**, not a mobile app. Readers browse without accounts; contributors submit text without accounts; the private browser-based editorial dashboard is for authorized staff. Preserve the approved hand-drawn bookshelf artwork and paper/ink/muted-blue visual identity.

## Current architecture

- Astro 7.5.2 with `@astrojs/cloudflare` 15.0.0 is the production website target. Informational pages are prerendered; D1-backed library, essay, contribution, sitemap, health and staff/API routes are server-rendered.
- `cloudflare.config.ts` and Cloudflare `cf` CLI 1.2.0 define three isolated modes: local development, non-indexed staging and production. This replaces older Wrangler-config instructions; secrets are set with `cf workers secrets update ... --worker ...` (the current `cf` equivalent of `wrangler secret put`).
- `worker/index.mjs` is the Worker API/admin adapter. D1 access uses static SQL and prepared `.bind(...)` values. Access JWTs establish staff identity; TES roles/assignment establish authorization. Public JWKS keys use Cloudflare edge fetch caching rather than mutable per-isolate request state, and unknown key IDs trigger one forced refresh. Turnstile Siteverify protects contributor writes.
- `src/lib/d1.ts` is the Astro D1 data-access layer. `src/middleware.ts` adds a strict nonce-based CSP to dynamic Astro responses. Worker HTML uses its own Web Crypto nonce; Astro preserves that CSP when proxying. Prerendered static HTML bypasses middleware, so `public/_headers` supplies a separate strict static CSP with no inline-script allowance.
- `src/assets/brand` holds the approved optimized WebP brand assets; Astro `Image` components declare width, height and alt text.
- `src/server.mjs`, `src/app.mjs`, `src/db.mjs` and `database/migrations/` remain a Node/SQLite reference adapter and retain the original 25-test regression suite. It is not production persistence.

Production submissions are text-only. Original uploads are deliberately rejected until the production private-storage and malware-scanning pipeline exists. Resend is an outbox adapter; real delivery requires verified credentials and sender DNS.

## Latest verified state

- `node --test`: **49 passed, 0 failed** (25 Node reference + 24 Worker/D1-compatible tests).
- `node scripts/check-config.mjs`: passed.
- `node scripts/audit-design.mjs`: passed (1.25 scale, two type families, 8px rhythm, body/display role split, reduced motion, Astro images with dimensions/alt, body/display font role separation, no public image bypass, orphaned CSS selector or unreferenced Astro component).
- `node scripts/audit-d1.mjs`: passed (static SQL source convention and `.bind(...)` helpers).
- Worker tests execute the D1 migration SQL in a SQLite-compatible harness and mock Access JWKS, Turnstile Siteverify and Resend. They are not a workerd or live-provider test. Two tests assert JWKS edge-cache options and unknown-`kid` refresh behavior.
- CSP tests assert strict directives, fresh per-response Web Crypto nonce and matching JSON-LD nonce, plus strict static `_headers` policy for prerendered pages. This is not a live browser CSP report.
- Previous local backup restore passed SQLite integrity and foreign-key checks. This does not validate D1 restore.
- `astro check`, Astro build, `cf build`, `cf dev`/workerd, Lighthouse and live Cloudflare integrations remain unrun because npm registry DNS failed and installed Node is below the declared minimum.

## Immediate next actions

1. In a network-connected environment with Node 22.22+, install the pinned direct dependencies and generate/commit the lockfile after reviewing it.
2. Run `npm run check`, `npm run cf:build`, `npm run cf:dev`, and verify the actual Worker bundle/asset routing/D1 binding.
3. Run local browser E2E and Lighthouse on the built site; do not infer a 90+ score from source audits.
4. Only after separate authorization, create isolated remote staging resources and execute staging tests for Access, Turnstile, D1, Resend and recovery.
5. Keep all purchases, DNS changes, remote secrets and public deployment behind explicit Stage B authorization.

## Key files

`README.md`, `cloudflare.config.ts`, `astro.config.mjs`, `src/middleware.ts`, `src/layouts/SiteLayout.astro`, `src/lib/d1.ts`, `worker/index.mjs`, `worker/access.mjs`, `worker/crypto.mjs`, `database/cloudflare/migrations/`, `scripts/audit-design.mjs`, `scripts/audit-d1.mjs`, `docs/PROJECT_STATUS.md`, `docs/KNOWN_ISSUES.md`, `docs/DEPLOYMENT.md`.
