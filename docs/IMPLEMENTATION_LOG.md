# Implementation log

## 2026-12-25 — Poetcore and public endpoint hardening

- Opened draft PR #12 on `refinement/poetcore-fluid-security`; no merge or deployment was performed.
- Added the warm Poetcore palette, category-specific accents, differentiated textured dark bands, proportionate empty states, responsive hover/focus behavior, staggered reveals and extended magnetic targets. Retained the established outer grid and existing licensed photography.
- Added the homepage-only lazy ElementalFX fluid effect with warm palette, low quality, pointer-driven splats, idle pause/clear and reduced-motion/coarse-pointer/low-power fallbacks.
- Added action-specific server-side Turnstile verification for contribution, matching, contact and rights/removal. Matching verifies before any AI embedding call.
- Added native Workers Rate Limiting bindings for submissions and matching, retaining D1-backed IP counters as a second backstop.
- Added regression tests for invalid Turnstile, distinct actions, native limiter rejection and Worker fallback rights requests. The latest CI suite passes 68/68 tests (Quality run #123).
- Latest CI also passes Astro diagnostics (47 files, no errors/warnings/hints), config/design/SQL audits, Cloudflare build and isolated local D1 migrations 0001–0003.
- Still outstanding: real Turnstile widgets/keys, WAF rules and staging verification; Lighthouse, real-browser console QA, manual accessibility review, penetration/load testing and live provider checks.


## 2026-12-18 — Production engineering continuation

- Recovered the actual source archive after discovering the previous handoff archive contained only the Node prototype and not the Worker code previously described.
- Preserved the 25-test Node reference implementation and existing TES visual system.
- Added `worker/index.mjs` as a separate Cloudflare production adapter; it uses D1 async prepared statements and does not import the Node database/runtime.
- Added Cloudflare Access JWT verification (`worker/access.mjs`) including issuer/audience/time checks, RSA JWKS, key refresh on unknown `kid`, and stable subject binding.
- Added Web Crypto AES-GCM private-field encryption, HMAC lookup, random tokens, key IDs and previous-key ring (`worker/crypto.mjs`).
- Added the D1 schema with staff roles, submissions, public essay projections, review/audit events, encrypted outbox, contact/removal records, idempotency/rate-limit tables, indexes and final-active-admin trigger.
- Implemented text-only production submission, same-origin checks, bounded form parsing, Turnstile Siteverify, idempotent retry before single-use challenge verification, D1 batch persistence and minor-permission hold.
- Implemented public pages, published-only browse/search/filters/pagination, essay pages, sitemap, robots and health.
- Implemented Access-protected editor pages and APIs, assigned reviewer scope, notes, state machine, separate approval/publication, unpublish, assignment, team administration, audit, removal handling and one-time Access founder bootstrap.
- Implemented Resend outbox, stable provider idempotency key, retry locks/backoff and scheduled maintenance.
- Added Worker tests using a D1-compatible SQLite shim, ephemeral RSA JWTs and mocked Siteverify/JWKS/Resend. Combined suite was initially 40/40 before the final two production workflow tests; the current suite is 44/44.
- Added `wrangler.jsonc`, `.dev.vars.example`, ignored secret files and a repository configuration check to `npm run check`.
- Updated documentation to distinguish prototype, Worker adapter, test harness and external integration verification.
- Re-attempted Wrangler dependency install; npm registry DNS failed with `EAI_AGAIN`. No Wrangler bundling or deploy attempted.

- Added a real removal-request state transition: new linked requests move a published submission to `removal_requested`; decline restores public state when no other active request exists; completion unpublishes and withdraws. Added form honeypots for contact/removal, explicit disabled contribution state when Turnstile is unconfigured, and a final Worker config/import guard. Final suite is 44/44.

- Added explicit contribution honeypot regression: bot submissions return a neutral acknowledgement without creating submission/idempotency rows or consuming Turnstile; final suite is 44/44 (25 Node + 19 Worker). Restored the current local backup into an isolated destination: integrity check `ok`, no FK violations, user_version 3, three fictional submissions/public essays and no staff or contributor messages.

- Expanded Worker tests to cover every contributor email template in both HTML and plain text, including user-supplied title escaping. Current final suite is 44/44 (25 Node + 19 Worker).

- Reproduced the package from a clean source extraction on Node v22.16.0: setup generated new local-only secrets, seed created three fictional essays, config/syntax checks passed and the full test suite passed 44/44. Built a 77-file release ZIP with local `.env`, databases, storage, backups and caches excluded; archive integrity passed.


## 2026-12-21 — Rebuild brief: design system and security-source pass

- Read the linked Blake Crosley design rules, GoodUI pattern catalogue, Shokunin Aesthetic Web skill, Elite Design Core (typography, spacing, tokens, color, hierarchy), OWASP Input Validation/XSS/CSP/CSRF/Secrets guidance, Cloudflare Workers/D1/Static Assets documentation, Astro Images/View Transitions/Performance docs, DeployHQ Astro performance checklist and web.dev Core Web Vitals guidance. Source URLs and exact rules are recorded in `docs/RESEARCH_REGISTER.md` and `docs/RESEARCH_REPORT.md`.
- Locked public typography to Georgia display headlines + system UI body; essay body, excerpts and all reading/UI copy use the body stack. All font sizes trace to an eight-token 1.25 scale. Body line-height 24px derives the 8px spacing unit.
- Removed redundant homepage quote/caption/placeholder shelf ornaments and orphaned CSS class selectors. Extended design audit to cross-check class selectors against source usage, in addition to Astro component/image checks.
- Added a separate strict Cloudflare `public/_headers` policy for prerendered static pages, which bypass request-time middleware. Dynamic Astro/Worker CSP retains per-response Web Crypto nonce and matching JSON-LD nonce. No `unsafe-inline`, `unsafe-eval`, wildcard CSP source or `data:` images.
- Bound all D1 query values, including fixed visibility predicates, and extended SQL source audit to require `.bind(...)` after every production `prepare()`.
- Fixed the CSP test's nonce assertion to use exact string matching (nonce values may contain `+`); added a static-header CSP regression test.
- Latest `node --test`: 49 passed, 0 failed (25 Node reference + 24 Worker adapter tests). `check-config`, `audit-design`, `audit-d1`, and Python backup/restore syntax checks pass.
- The source scan found inline styles only in the transactional email HTML template, where email-client inline CSS is retained for compatibility; no webpage inline-style attributes are used.
- Still not run: Astro typecheck/build, `cf build`/workerd, Lighthouse 90+ scores, or live service checks. Registry DNS, installed Node version (22.16 vs required 22.22+) and absence of external service credentials prevent those claims.

**Historical note:** earlier implementation-log entries mention `wrangler.jsonc` and 44/46 test counts. The current architecture uses `cloudflare.config.ts` and the Cloudflare `cf` CLI; current test count is 49. Earlier entries are retained as historical records.


- Removed the mutable module-level Access JWKS cache. Public signing keys are cached at Cloudflare's edge through fetch cache options; unknown `kid` triggers one `cacheTtl: 0` refresh. Added two tests for edge-cache options/key rotation and a source-level config gate against mutable top-level `let`/`var` state and `Math.random()` in Worker security modules. Updated Access tests to install their own JWKS fixture instead of relying on cross-test isolate cache.
- Current test suite after those changes: 49 passed (25 Node reference + 24 Worker adapter).


## 2026-12-26 — Complete rebuild continuation and acceptance report

- Opened [PR #15](https://github.com/Abela111234/the-essay-shelf/pull/15) from `rebuild/complete-spec-2026-12-25`, based on the latest `main`.
- Completed the horizontal split intro with a 4.1-second static hold, responsive start size, measured header target and crossfade. Added a matching regression test.
- Fixed the matching result template contract and moved essay sorting onto the shared searchable-select with form submission.
- Kept the contribution UI to exactly Anonymous / Credit by name; the display-name field appears only for the named choice. The Worker retains legacy stored attribution values for compatibility.
- Added a transient matching-input behavior: no browser storage or app logging, one embedding, one query, and client reset after success.
- Aligned the controlled matching taxonomy, 40-published-essay gate and current feature flags with config audits and tests.
- Removed two unused root photography assets and rewrote the asset brief without generating or guessing replacements.
- Updated README, handoff, project status, known issues, launch checklist, deployment/API/security notes and the full acceptance report.
- Latest verified Quality run [51883846636](https://github.com/Abela111234/the-essay-shelf/actions/runs/51883846636): 75 tests passed, 0 failed; Astro/config checks, design and SQL audits, Worker build and all three Cloudflare D1 migrations passed in a disposable local emulator. Preview build passed.
- Still outstanding: the design audit does not yet cover the whole later-loaded CSS cascade; visual browser checks, Lighthouse, live provider/Turnstile/WAF verification, live corpus count, manual accessibility and staging acceptance remain unverified. No staging or production deployment was performed.
