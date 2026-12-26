# Project status

**Last updated:** 26 December 2026  
**Stage:** Complete rebuild implemented in PR #15; CI and Cloudflare preview build are green; no staging or production deployment performed by this continuation  
**Build target:** Astro 7.5.2 + Cloudflare Workers + D1  
**Branch:** `rebuild/complete-spec-2026-12-25`  
**Verified branch head:** `6643a1609b04833637d31c122d8af018ebb57428`  
**Latest Quality result:** [75 tests passed, 0 failed; checks and local D1 migrations passed](https://github.com/Abela111234/the-essay-shelf/actions/runs/51883846636)

## Product

The Essay Shelf is a free, author-respecting library of authentic college application essays voluntarily shared by their authors. It is not an admissions prediction service, essay-writing agency, ranking platform or social network. Readers browse without accounts. Contributions are reviewed and approved before publication.

## Current implementation

- Shared 1280px responsive container, warm editorial visual system, responsive header and footer, and a 200–300ms Astro View Transitions route lifecycle.
- First-session horizontal cinematic intro with a 4.1-second static hold, vertical panel exits, responsive header-logo docking and reduced-motion bypass.
- Homepage-only fluid effect, lazily initialized and disabled for reduced motion, coarse pointers, small screens and low-power devices.
- Searchable-select component used for essay filters and sorting; accessible roles, keyboard interaction and change-driven form submission.
- Contribution form with exactly two public credit choices (Anonymous / Credit by name), conditional display-name field, bounded text, character counters, idempotency and unsaved-progress protection.
- Public information pages, custom 404, essay reading view, saved list, search/discovery, social metadata and Astro-optimized image assets.
- Cloudflare Worker API/admin logic, D1 persistence, Access-based staff authentication, roles/assignments, editorial review, separate approval and publication, removal workflow and email outbox.
- Public write schemas, Turnstile, native rate-limit bindings, D1 backstops, origin checks, strict nonce CSP, security headers and bound SQL queries.
- Anonymous essay matching code is wired but gated at 40 published essays and requires configured AI, Vectorize and Turnstile resources.

## Anonymous matching

The single model constant is `@cf/baai/bge-base-en-v1.5`; vectors are 768-dimensional with cosine similarity. The runtime threshold is `MATCHING_MIN_PUBLISHED_ESSAYS = 40`. The route, navigation and endpoint check readiness at request time, and the endpoint revalidates every Vectorize ID against currently published, embedded D1 rows.

Vectorize index names:
- Staging: `tes-essay-matching-staging`
- Production: `tes-essay-matching-production`

Metadata indexed for filtering: `background_category`, `primary_theme`, `visibility`. The complete theme-tag array is stored in vector metadata as an unindexed JSON string.

The matching input is transient: one embedding call, one Vectorize query, no D1 write, no browser storage and no raw-input logging. The client clears the field after a successful search. The live database's exact published-essay count was not queried during this CI-only continuation; the code gate is 40 and should not be reported as open until the deployed runtime proves all requirements.

## D1 changes for matching

- Migration 0002 adds `theme_tags`, `background_category` and `intended_major` to private `submissions`.
- Migration 0002 adds those same three fields plus `embedding_status` and `embedded_at` to `published_essays`. Existing rows are reset to `NULL` embedding state; new public projections receive `pending`.
- Migration 0003 adds bounded retry/claim fields: `embedding_attempts`, `embedding_claim_token` and `embedding_claimed_until`.

No visitor-description or matching-query column is introduced.

## Verified automation

| Check | Result | Qualification |
|---|---|---|
| Astro diagnostics | Passed | Astro diagnostics completed without blocking errors; Cloudflare Worker build completed |
| Node tests | **75 passed, 0 failed** | Includes Worker, route, security, form, matching and regression tests |
| Cloudflare/config audit | Passed | No remote resources accessed |
| Design audit | Passed | Type/spacing tokens in the two base stylesheets, asset/source hygiene and orphan checks |
| D1 SQL audit | Passed | Four data-access files use fixed SQL and parameter binding |
| Cloudflare Worker build | Passed | Development/offline bindings |
| D1 migrations 0001–0003 | Passed | Disposable local D1 emulator only; no live database modified |
| Cloudflare PR preview build | Passed | Isolated preview only; not the existing staging Worker |

## Acceptance gaps — do not overstate

- The design audit does not yet scan all later-loaded legacy CSS. Those files retain raw font sizes and spacing declarations, so global tokenization remains partial.
- No manual browser/responsive testing, route-by-route console inspection, keyboard/screen-reader audit or internal-link walkthrough has been performed for this branch.
- Lighthouse and Core Web Vitals have not been measured; no before/after scores exist.
- Live Turnstile, Access, Workers AI, Vectorize, email delivery, rate-limit behavior and matching round-trip have not been verified against Cloudflare services in this pass.
- The current live D1 corpus count has not been fetched; only the code-level threshold is verified.

## Deployment boundary and owner actions

The changes remain in PR #15. No staging or production deployment was made by this continuation. Existing staging resources are separate from this PR preview. Create Turnstile widgets/keys and WAF rules in the Cloudflare dashboard, then verify those flows on staging. Confirm the staging Vectorize metadata indexes and perform a real embedding/query test. Production D1, Vectorize, secrets, domain/DNS and deployment need separate owner authorization.

Original uploads remain disabled until a real private R2 + malware-scanning + quarantine + deletion/retention workflow is in place. Resend delivery requires valid provider credentials and sender DNS. Existing photography is retained pending TES-owned or specifically approved mission-specific replacements.
