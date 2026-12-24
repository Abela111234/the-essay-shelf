# Restart handoff

## Current continuation checkpoint — 2026-12-24

This section supersedes older branch and staging instructions below.

- Active branch: `main`.
- PR [#11 — Build the foundations for anonymous essay matching](https://github.com/Abela111234/the-essay-shelf/pull/11) was squash-merged on 2026-12-24 as commit `843ddc06a554e175f678c407320c53120791a314`.
- The latest feature-branch Quality workflow (#106) passed on `4e57cf856225193984f9d100607242e2677690c2`: Astro checks, project tests, configuration/design/SQL audits, Cloudflare Worker build, and isolated local D1 migration verification. The fix was to avoid TypeScript's literal-type narrowing on the configured matching flag.
- Staging D1: `tes-staging`, UUID `b1c41bcd-9cac-4096-850a-6de6a8c613f4`; migrations `0001`–`0003` applied successfully on 2026-12-24.
- Staging Vectorize index: `tes-essay-matching-staging`, 768 dimensions, cosine metric.
- Staging Worker: `the-essay-shelf-staging`, deployed at https://the-essay-shelf-staging.abelsamuel835.workers.dev (version `f5ec839f-24b0-4efe-a639-5f3dd5b3ed88`).
- Live staging smoke tests on 2026-12-24: `/healthz` HTTP 200; `/robots.txt` HTTP 200 with `Disallow: /`; `/match` HTTP 200 and renders the intended collection-growing state; same-origin `POST /api/match` HTTP 503 with the expected matching-disabled response. The `/match` page is noindex/non-interactive until the feature flag, resources and 18-indexed-essay threshold are satisfied.
- There are currently no published essays in the matching corpus. The five-minute staging embedding schedule is configured, but real Workers AI embedding and Vectorize query/write behavior has not yet been exercised against essays.
- Staging has `ESSAY_EMBEDDING_ENABLED=true`, `ESSAY_MATCHING_ENABLED=false`, and `PUBLIC_INDEXING_ENABLED=false`. Do not enable matching simply to make the smoke test pass.
- Production is **not deployed**. The checked-in production config expects `TES_PRODUCTION_D1_DATABASE_ID`, and the production D1 database and Vectorize index have not been provisioned. Access and Turnstile values remain placeholders; production secrets and custom-domain/DNS setup have not been completed. Do not run a production deploy until those prerequisites are verified.
- Production matching and embedding must remain disabled until production resources are configured, privacy/security checks are completed, and a real corpus is available. The public page can be present before then and should show the collection-growing state.

### Next release steps

1. Confirm the production Cloudflare account, custom domain and DNS ownership.
2. Provision the production D1 database and matching Vectorize index; store the returned D1 UUID locally as `TES_PRODUCTION_D1_DATABASE_ID` in the ignored `.env`.
3. Apply production migrations only after confirming the selected database UUID. Configure production Access, Turnstile and Worker secrets separately from staging.
4. Run `npm run cf:deploy` only after the full production environment is ready. Keep the matching feature flag off; verify the public `/match` page and core reader routes before enabling anything.
5. When the essay corpus exists, enable production embedding, confirm real AI/Vectorize indexing, and only then consider opening anonymous matching after at least 18 public essays are embedded.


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
