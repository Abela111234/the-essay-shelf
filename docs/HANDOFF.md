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

## Latest verified state — 25 December 2026

- Draft PR [#12 — Warm Poetcore redesign and public endpoint hardening](https://github.com/Abela111234/the-essay-shelf/pull/12) remains open and unmerged.
- Latest branch-head Quality workflow [#126 — passed](https://github.com/Abela111234/the-essay-shelf/actions/runs/51699235668), on head commit `f1891044de6b8f2c922e400ca6740a08e9db7969`.
- Astro diagnostics: 47 files, 0 errors, 0 warnings, 0 hints.
- Node tests: 68 passed, 0 failed.
- Configuration audit, design audit and D1 SQL audit passed.
- `cf build --mode development` passed.
- Migrations `0001`, `0002`, `0003` passed against a disposable local D1 emulator; no live database was changed.
- Public write schemas validate submission, matching, contact and rights/removal forms. Turnstile Siteverify checks success, hostname and action on all four paths. Submission and matching also have native Workers rate-limit bindings with D1 backstops.
- The homepage fluid layer uses `@elementalfx/fluid@0.1.1`, lazy-loaded on the homepage only and disabled for reduced motion, coarse pointer, small screens and detected low-power devices.
- Cloudflare generated an isolated PR preview automatically. It has not been promoted to the existing staging Worker or production; the existing staging Worker is a separate earlier deployment.
- Dashboard tasks remain: Turnstile widgets/keys for staging and production, WAF rate-limit rules, and live staging verification.
- Lighthouse, browser-console checks on every route, manual keyboard/screen-reader review, independent WCAG assessment, penetration testing, load testing and live provider checks remain unverified. No Lighthouse score is claimed.

## Immediate next actions

1. Complete Cloudflare dashboard Turnstile setup and WAF rate-limit rules for staging and production.
2. Test the PR preview, then promote to the existing staging Worker only with owner authorization; exercise all public write paths and real challenge tokens there.
3. Run mobile/desktop Lighthouse and route-by-route browser console/responsive checks. Record actual scores; do not infer them from CI.
4. Request original TES desk/handwriting/books/study photos and an optional social-share image; retain current licensed photography until approved originals are available.
5. Complete keyboard/screen-reader review, independent accessibility review and security/load testing before production promotion.

## Key files

`README.md`, `cloudflare.config.ts`, `astro.config.mjs`, `src/middleware.ts`, `src/layouts/SiteLayout.astro`, `src/lib/d1.ts`, `worker/index.mjs`, `worker/access.mjs`, `worker/crypto.mjs`, `database/cloudflare/migrations/`, `scripts/audit-design.mjs`, `scripts/audit-d1.mjs`, `docs/PROJECT_STATUS.md`, `docs/KNOWN_ISSUES.md`, `docs/DEPLOYMENT.md`.
