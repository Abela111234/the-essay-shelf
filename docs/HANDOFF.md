# Restart handoff

## Current continuation checkpoint — 2026-12-25

This section supersedes earlier branch, design and test-count instructions below.

- Active refinement branch: `refinement/poetcore-fluid-security`.
- Draft PR [#12 — Warm Poetcore redesign and public endpoint hardening](https://github.com/Abela111234/the-essay-shelf/pull/12) is open against `main`. It has not been merged or promoted to the existing staging Worker or production. Cloudflare automatically produced an isolated PR preview for an earlier commit.
- Latest Quality workflow: [run #123 — passed](https://github.com/Abela111234/the-essay-shelf/actions/runs/51698900473), commit `c09ef68a582c46ed415f3648836af72859082eef`.
- Verified in that run: Astro diagnostics (47 files, 0 errors/warnings/hints), 68/68 tests, configuration audit, design audit, SQL audit, `cf build --mode development`, and all three migrations against a disposable local D1 database.
- The design layer uses warm paper/ink and terracotta `#A34F36`, marigold `#D9A441`, rose `#96586B`, moss `#5B713F`, teal `#386E67` and plum `#775B82`. Existing asymmetric layout and licensed photography were retained.
- Homepage-only fluid interaction uses `@elementalfx/fluid@0.1.1`, lazily imported, low quality, warm palette, pointer splats, idle pause/clear and reduced-motion/coarse-pointer/low-power fallbacks.
- Public write endpoints now use action-bound server-side Turnstile verification: `tes_contribute`, `tes_match`, `tes_contact`, `tes_removal`. Submission and matching also use native Workers Rate Limiting bindings plus D1 backstops.
- Cloudflare dashboard actions remain outstanding: create staging/production Turnstile widgets and keys; add WAF rate-limit rules; test real tokens and limits on staging. No production merge/deploy is authorized by this PR.
- Lighthouse, real-browser console checks, manual keyboard/screen-reader review, independent WCAG review, penetration testing and real live-provider verification have not been run. Do not claim Lighthouse scores.
- Existing staging resources/deployment noted below remain separate from this unmerged PR; the refinement branch has not been promoted to the existing staging Worker or production.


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
