# Project status

**Last updated:** 2026-12-25  
**Stage:** Existing staging environment is separate; Poetcore refinement is in draft PR #12; an isolated Cloudflare PR preview exists, but the changes are not promoted to staging or production  
**Current build target:** Astro 7.5.2 + Cloudflare Workers + D1  
**Refinement branch:** `refinement/poetcore-fluid-security`  
**Latest automated test result:** 68 passed, 0 failed (Quality run #123)

## Product direction

The Essay Shelf is a free, author-respecting library of authentic college application essays voluntarily shared by their authors. It is not an admissions prediction service, essay-writing agency, ranking platform or social network. The public redesign puts the student's story and its own context first.

## Current Poetcore refinement — 25 December 2026

Draft PR [#12](https://github.com/Abela111234/the-essay-shelf/pull/12) adds a warm paper/ink palette, category-specific accents, textured differentiated dark bands, proportionate empty states, responsive card/focus/hover behavior, asymmetric reveal timing and homepage-only pointer-driven fluid. The current branch is CI-green (Astro, 68 tests, config/design/SQL audits, Cloudflare build and isolated local D1 migration checks). PR #12 remains draft and unmerged; Cloudflare's PR preview is separate from existing staging and production.

Turnstile verification is action-bound on contribution, matching, contact and rights/removal writes. Submission and matching use native Workers Rate Limiting bindings plus D1 backstops. The dashboard widgets/keys and WAF rules still need owner setup. Lighthouse and manual browser/accessibility checks remain unverified.

## Public experience delivered

- New warm editorial art direction with ivory, parchment, espresso, terracotta, olive and restrained gold.
- System-available editorial display and interface/body typography with an 8-step 1.25 scale and tokenized spacing.
- Responsive shared navigation with active-page state, native mobile disclosure, visible focus and skip link.
- Re-composed homepage with existing local brand artwork, featured essay grid, principle band, discovery and contribution sections.
- Visual Explore layout with typographic covers, search suggestions, narrowable filter options, combined URL-backed filters, removable filter chips, clear action, recent/oldest/title sorting and pagination.
- Discover page generated only from published categories, countries, universities and application years.
- Individual essay reading page with constrained reading layout, author attribution, read-time estimate, contribution note, progress element, save/share actions, related essays and the existing removal-request path.
- Account-free local reading list stored in the visitor's browser; `/saved` is noindex.
- Static public pages (About, Guidelines, Privacy, Copyright, Contact and 404) remain on the shared layout.
- Existing typography-based cover art avoids implying that an unapproved photograph depicts an author's actual experience.

## Product and backend architecture preserved

- Astro server-rendered routes and Cloudflare Worker runtime.
- D1 as the public essay source and admin data store.
- Separate development, staging and production modes/bindings.
- Protected editorial administration and Access JWT authorization.
- Staff roles/capabilities, reviewer assignment scope, separate approval/publication steps, audit events, team management, removal workflow and email outbox.
- Contributor consent, attribution controls, private email handling, encrypted private content, minor-permission safeguards, idempotency, rate limits and Turnstile.
- Production document upload remains disabled; no new upload path has been introduced.
- CSP/security headers and static SQL binding conventions.

## Actual verification

| Check | Result | Scope / limitation |
|---|---|---|
| `node --check public/js/editorial.js` | **Passed** | New public interaction script syntax |
| `npm test` | **50 passed, 0 failed** | Existing Node reference and Worker-adapter tests plus deterministic sort/pagination regression |
| `npm run audit:design` | **Passed** | Type scale, font roles, spacing, reduced motion, Astro asset and source hygiene checks |
| `npm run audit:d1` | **Passed** | Fixed SQL and bound parameters across data-access files |
| `npm run check:config` | **Passed** | Astro/Cloudflare configuration invariants and environment separation; no remote resources accessed |
| D1 migrations | Prior harness tests pass | SQLite compatibility tests, not a real Cloudflare D1 instance |
| CSP/security regression suite | Passed within automated tests | Not an actual browser CSP violation audit |
| Astro compiler/build | **Not run** | Dependencies unavailable; Node is below declared minimum |
| Cloudflare `cf build` / `cf dev` | **Not run** | CLI package unavailable in this environment |
| Browser visual/functional QA | **Not run for this revision** | Fresh Astro output could not be built and inspected |
| Lighthouse/Core Web Vitals | **Not measured** | No scores claimed |
| Live D1/Access/Turnstile/Resend | **Not run** | No live environment or credentials were used |

## Environment blockers

- Available Node: `v22.16.0`; project requirement: `>=22.23.4`.
- npm registry lookup failed with DNS `EAI_AGAIN`; dependencies could not be installed.
- Astro `check`/build and Cloudflare `cf build` have not been run on this revision.
- No real Cloudflare account, staging D1 database, Access application, Turnstile widget or mail-provider credentials have been used.

## Additional verification still required

1. Clean dependency installation on Node 22.22+ and execute `npm run check` plus `npm run cf:build`.
2. Local Worker/D1 fixture run with all public routes and private admin workflows isolated.
3. Fresh browser inspection at 360 × 800, 390 × 844, 768 × 1024, 1440 × 900 and 1920 × 1080.
4. Keyboard-only, screen-reader, zoom and reduced-motion review; contrast measurement and WCAG 2.2 AA assessment.
5. Test search, combined filters, URL refresh, sort, pagination, empty state, saved list, clipboard/share, menu, reading progress, contribution, contact, removal and 404 journeys.
6. Lighthouse runs on representative routes and Core Web Vitals collection at p75; targets LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1.
7. Authorized staging D1/Worker/Access/Turnstile/mail setup and full staging acceptance matrix, with no production records or secrets copied.
8. Explicit authorization before domain, secrets, DNS or production deployment activity.

## Maintenance notes

- `src/db.mjs` is the local Node reference adapter and uses experimental `node:sqlite`; it is not production persistence.
- Local SQLite and D1 migrations are separate. Any future schema change must update and test both deliberately.
- D1 query text must remain static; request values must be bound. `npm run audit:d1` enforces the source convention.
- Saved essays live only in each reader's browser `localStorage`; they are not synced, backed up or accessible from other devices.
- No essay cover image field is present in D1. Do not introduce an image association without a permissions, review, rights, alt-text and deletion workflow.
- No remote resource was created or changed during this redesign work.
