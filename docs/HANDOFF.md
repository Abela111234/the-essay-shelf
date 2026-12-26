# Restart handoff

**Last updated:** 26 December 2026

## Current continuation checkpoint

- Repository: `Abela111234/the-essay-shelf`.
- Active branch: `rebuild/complete-spec-2026-12-25`.
- Pull request: [#15 — Complete TES rebuild and gate anonymous essay matching](https://github.com/Abela111234/the-essay-shelf/pull/15), targeting `main`.
- Verified branch head at this checkpoint: `6643a1609b04833637d31c122d8af018ebb57428`.
- Latest verified Quality workflow: [run 51883846636 — passed](https://github.com/Abela111234/the-essay-shelf/actions/runs/51883846636).
- The preview build check and the full Quality workflow passed. Quality ran Astro diagnostics, 75 Node tests, Cloudflare/config checks, the design audit, the SQL audit, `cf build --mode development`, and migrations 0001–0003 against a disposable local D1 emulator.
- This continuation has not deployed to the existing staging Worker or production. No live D1, Vectorize, Workers AI, Access, DNS or production secret was changed.

## What PR #15 contains

- A shared 1280px page container, responsive gutters and common layout rhythm.
- Astro ClientRouter/View Transitions with a persistent header and page-load lifecycle setup.
- The first-session horizontal cinematic intro: a 4.1-second static hold, two vertical panel exits, responsive logo docking and reduced-motion bypass.
- Homepage-only pointer-driven fluid interaction with reduced-motion, coarse-pointer, small-screen and low-power fallbacks.
- A unified accessible searchable-select; essay sorting now uses the same component and submits the URL-backed filter form.
- Contribution form validation, two public credit choices, conditional display-name input, idempotency, dirty-form protection and server-side validation.
- Editor-controlled matching tags, publication gating, bounded/retriable embedding queue and separate staging/production Vectorize bindings.
- Anonymous matching with a 40-published-essay runtime gate, no navigation link while unavailable, server-side Turnstile and a D1 visibility/embedding re-check before returning an essay.
- Strict public form schemas, parameterized D1 queries, action/hostname-bound Turnstile validation, native rate limits, origin checks and security headers.
- Matching-result template and sorting regressions fixed; unused root-level photography files removed; the asset requirements brief corrected.

## Matching implementation map

| Responsibility | Location |
|---|---|
| Single source of model, limits and 40-essay gate | `src/matching-constants.mjs` |
| Shared theme/background vocabulary and legacy normalization | `src/matching-taxonomy.mjs` |
| Editor tagging and publish blocking | `worker/index.mjs` |
| Embedding queue, retry claims, vector upsert, match query and D1 join-back | `worker/matching.mjs` |
| Reader form and unavailable/coming-soon state | `src/pages/match.astro` |
| Route, navigation and API feature checks | `src/pages/match.astro`, `src/layouts/SiteLayout.astro`, `worker/index.mjs` |
| D1 matching metadata | `database/cloudflare/migrations/0002_essay_matching_metadata.sql` |
| Bounded retry/lease fields | `database/cloudflare/migrations/0003_embedding_attempts.sql` |

The model is `@cf/baai/bge-base-en-v1.5`, 768 dimensions, cosine similarity. The configured indexes are `tes-essay-matching-staging` and `tes-essay-matching-production`. The indexed Vectorize metadata fields are `background_category`, `primary_theme` and `visibility`; full `theme_tags` metadata is retained as an unindexed JSON string.

The code checks the 40-essay threshold at request time, not build time. The matching route and nav remain unavailable until the published corpus and AI/Vectorize/Turnstile resources are ready. This CI run does not read the live D1 corpus count; do not state a current live count without checking that environment.

## Privacy invariant

The reader's free-text matching description is accepted for a single embedding and a single Vectorize query, then discarded. It is not written to D1, browser storage, analytics or application logs. Matching failures use a fixed message without the supplied text. The browser form resets after a successful search. The BGE model is documented by Cloudflare as zero-data-retention; live provider behavior still needs to be exercised on staging.

## Important design-audit qualification

The automated design audit verifies the type scale and spacing tokens in the two base sheets, `public/css/site.css` and `public/css/redesign.css`, plus Astro asset/source hygiene. Several later-loaded legacy stylesheets (`experience.css`, `homepage.css`, `photography.css`, `poetcore.css`, `premium-experience.css` and `visual-refinements.css`) still contain raw font-size and spacing declarations. The current green audit does not prove that every declaration across the full CSS cascade follows the 8px scale. Treat the global spacing/type cleanup as **partial**, not complete.

## Owner-side / external work still required

1. In Cloudflare, create and configure the staging and production Turnstile sitekeys/secrets; add the intended WAF rate-limit rules. Then test valid, invalid, expired, replayed, wrong-action and wrong-hostname tokens on staging.
2. Verify the staging Vectorize index and metadata indexes exist and exercise one real BGE embed → upsert → query cycle with a published test essay. Do not create or modify production resources as part of that test.
3. Complete real-browser checks at 375, 768, 1024, 1440 and 1920px; verify the home → inner page → home transition, intro timing/docking, every combobox with keyboard only, form errors, browser console and network requests.
4. Run Lighthouse on representative desktop and mobile pages and record actual Performance, Accessibility, Best Practices and SEO scores. No score has been inferred from CI.
5. Complete manual keyboard/screen-reader and WCAG 2.2 AA review, plus penetration/load testing.
6. Provide or approve mission-specific original TES photography before any existing image is replaced. No replacement photographs or new brand assets were fabricated in this pass.

Production D1, the production Vectorize index, production secrets, production domain/DNS and production deployment remain outside this PR. Production document uploads remain disabled until a private-storage, malware-scanning and deletion pipeline exists.
