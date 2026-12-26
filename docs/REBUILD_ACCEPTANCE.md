# TES complete rebuild — acceptance and final implementation report

**Review date:** 26 December 2026  
**Pull request:** [#15 — Complete TES rebuild and gate anonymous essay matching](https://github.com/Abela111234/the-essay-shelf/pull/15)  
**Implementation code verified:** `6643a1609b04833637d31c122d8af018ebb57428` (later commits in this branch updated documentation only).  
**CI evidence:** [Quality run 51883846636 — passed](https://github.com/Abela111234/the-essay-shelf/actions/runs/51883846636) and Cloudflare's isolated PR preview build check passed.

This report distinguishes source/CI verification from live Cloudflare, real-browser and performance verification. A green build is not a launch certification.

## Parts 0–10

| Part | Requirement | Status | Evidence / qualification |
|---:|---|---|---|
| 0 | Product context, privacy-first audience and Poetcore direction | **Implemented** | Student-led essay library, no reader account requirement, existing editorial workflow and consent boundary retained. No new fictional testimonials or essay content introduced. |
| 1 | Shared 1280px container, responsive 24/48/80px gutters, 8px spacing scale, readable text measure and card insets | **Partial** | Shared `PageContainer` and `layout-system.css` implement the required widths/gutters and token values. The base design audit checks `site.css` + `redesign.css`, not the entire CSS cascade; later-loaded legacy CSS files still contain raw font-size/spacing values. Manual 375px and 1440px gutter-line checks have not been performed. |
| 2 | Sticky header at all breakpoints, aligned logo/nav and initially hidden header logo | **Implemented in source; manual QA pending** | Shared persistent header, scroll-state behavior and responsive nav are present. No visual pass has been run at 375, 768, 1024, 1440 and 1920px. |
| 3 | Astro View Transitions lifecycle and persistent header | **Implemented in source; exact navigation scenario unverified** | ClientRouter, persistent header and `astro:page-load` / before-swap initialization are covered by regression tests. Home → inner page → home was not manually exercised at 375px and 1440px. |
| 4 | First-load cinematic intro | **Implemented and regression-tested** | Static 4.1-second hold, horizontal split, two `translateY` panel exits, responsive start scale, actual header-logo geometry measurement, 550ms dock, final crossfade and reduced-motion bypass. The actual 4+ second hold and pixel-perfect docking still need visual browser verification. |
| 5 | Fluid hero effect, hover/focus/reveal/count reactivity, warmth, empty-state restraint and palette | **Implemented in source; performance and palette review pending** | Homepage-only `@elementalfx/fluid@0.1.1`, lazy setup and low-power/reduced-motion fallbacks; focus, reveals, counters and magnetic CTA interactions exist. Lighthouse/battery profiling has not been run. Existing accent values are terracotta `#A34F36`, marigold `#D9A441`, rose `#96586B`, moss `#5B713F`, teal `#386E67` and plum `#775B82`. Do not expand the palette without owner review. |
| 6 | One accessible searchable-select for filter/choice fields | **Implemented and regression-tested** | Shared combobox handles live filtering and keyboard interaction; category/university/country/year filters and sort use it. Keyboard-only verification of every rendered instance is still outstanding. |
| 7 | Two-choice credit field, server/client validation, counters, idempotency and unsaved-progress warning | **Implemented and regression-tested** | Public choices are exactly Anonymous and Credit by name; Display name is conditionally enabled. Server schemas, length/content validation, strict email validation, counters, idempotency and navigation/leave guards are covered by tests. Browser profiling of the contribution form has not been run. |
| 8 | AI essay matching, editor taxonomy, embedding queue and 40-essay live gate | **Implemented in source; live provider verification pending** | D1 migrations, editor tagging, publish blocking, background retry queue, single-request matching form/API and route/nav/API checks are wired. The live D1 published count and real AI/Vectorize round-trip were not queried in this CI-only pass. |
| 9 | SQL/input security, Turnstile, rate limits, secrets, CSP, uploads and robust form errors | **Source-level implementation and tests passed; dashboard/live checks pending** | Strict Zod schemas, bound SQL, escaping, origin checks, action/hostname-bound Siteverify, native rate limits, D1 backstops, per-response CSP nonces, static CSP and security headers are present. Original document uploads are deliberately rejected. Dashboard Turnstile/WAF and real token tests remain owner actions. |
| 10 | Repo-wide first-impression audit, alt/labels, favicon/OG/404, pluralization, links, Lighthouse and breakpoints | **Partial** | Astro asset and source-hygiene audits passed; custom 404, favicon, social metadata and labelled form controls exist. No browser console sweep, exhaustive internal-link test, manual pluralization review, breakpoints pass or Lighthouse run was performed. |

## Verified automated result

The latest full Quality run reported:

```text
Node tests                              75 passed, 0 failed
Cloudflare/Astro config audit           passed (no remote resources accessed)
Design source audit                     passed (scope: two base CSS files + source/assets)
D1 SQL audit                            passed (four data-access files)
Cloudflare Worker build                 passed
Cloudflare D1 migrations                0001, 0002, 0003 passed in disposable local emulator
Cloudflare PR preview build             passed
```

No live database was migrated and no staging or production deployment was performed by this continuation.

## D1 schema changes

Migration `0002_essay_matching_metadata.sql`:
- Adds nullable `theme_tags TEXT`, `background_category TEXT` and `intended_major TEXT` to `submissions`.
- Adds those three columns to `published_essays`.
- Adds `embedding_status TEXT` to `published_essays`, defaulting new projections to `pending` and constrained to `pending`, `embedded` or `failed`.
- Adds nullable `embedded_at TEXT`.
- Resets pre-existing published rows to `NULL` embedding state so they can be picked up deliberately by the backfill queue.

Migration `0003_embedding_attempts.sql`:
- Adds non-negative `embedding_attempts INTEGER NOT NULL DEFAULT 0`.
- Adds nullable `embedding_claim_token TEXT`.
- Adds nullable `embedding_claimed_until TEXT` for expiring work claims.

No table or column stores visitor-submitted matching text.

## Vectorize and matching map

- Model: `@cf/baai/bge-base-en-v1.5`.
- Dimensions: 768; metric: cosine.
- Staging index: `tes-essay-matching-staging`.
- Production index configured in code: `tes-essay-matching-production` (production resource has not been created by this task).
- Metadata fields indexed: `background_category`, `primary_theme`, `visibility`.
- Full `theme_tags` is attached to each vector as JSON-string metadata but is not itself indexed as an array.
- Editor taxonomy: `src/matching-taxonomy.mjs`.
- Shared constants and 40 threshold: `src/matching-constants.mjs`.
- Embedding queue, retries, vector upsert, vector query and D1 join-back: `worker/matching.mjs`.
- Editor tagging/publish block and matching request validation: `worker/index.mjs`.
- Visitor form: `src/pages/match.astro`.
- Route/nav gate: `src/pages/match.astro` and `src/layouts/SiteLayout.astro`.

The code-level threshold is 40 published essays and is re-evaluated at request time. The matching endpoint separately checks the threshold and only returns IDs that still exist in D1 with `visibility='published'` and `embedding_status='embedded'`. The exact live corpus count was not retrieved during this CI-only task; the code gate is verified, but do not claim a live count or enabled state without checking the deployed D1 environment.

## Matching-input privacy statement

The visitor description is embedded once, queried once and then discarded. It is not stored in D1, browser storage, analytics or application logs. The matching failure path uses a fixed log message without visitor text. The result query fetches only published, embedded essays; it does not return the visitor description or derive a profile. The client disables autocomplete and clears the field after successful search.

Cloudflare's model documentation identifies BGE Base as zero-data-retention. This source-level design and vendor setting do not replace an actual staging request/log inspection.

## Approximate Workers AI cost

The implementation uses BGE Base with a 512-token model input limit. Its own input truncation limits are 1,400 characters for an essay embedding and 1,000 characters for the reader query. The implementation does not record per-call tokenizer counts, so exact average input tokens cannot honestly be claimed. A conservative maximum calculation uses the full 512-token model limit.

Cloudflare's current published pricing lists **6,058 neurons per million input tokens** for `@cf/baai/bge-base-en-v1.5`, and **$0.011 per 1,000 neurons** above the 10,000-neuron daily free allocation:
- Maximum one-essay embedding: `6,058 × 512 / 1,000,000 = 3.10 neurons` (about **$0.000034**).
- Maximum one visitor match request: one query embedding, same upper bound of **3.10 neurons** (about **$0.000034**).
- One essay embedding plus one match query at both maxima: about **6.20 neurons** (about **$0.000068**).

These are conservative per-call ceilings, not measured average usage; real billing follows the actual tokens processed. This calculation excludes Vectorize, D1, Worker request and other platform charges.

Sources: [BGE Base model limits and zero-data-retention statement](https://developers.cloudflare.com/workers-ai/models/bge-base-en-v1.5/) · [Workers AI pricing (neuron rates)](https://developers.cloudflare.com/workers-ai/platform/pricing/).

## Security fixes in code

- **SQL injection:** D1 calls use fixed SQL statements and bound parameters; the CI SQL audit passed.
- **Unexpected form fields / schema bypass:** all four public write paths use strict Zod schemas with allowlisted fields and bounds.
- **Cross-origin writes:** public write requests must match the configured site origin and pass fetch-site checks.
- **Automated form abuse:** Turnstile is verified server-side and checks success, hostname and expected action; native IP-keyed rate limits and a D1 backstop protect submission/matching.
- **Script injection:** user-rendered text is escaped; matching cards use textContent; dynamic Worker/Astro HTML receives nonce-based CSP and static pages receive a separate restrictive CSP.
- **Credential leakage:** runtime secrets are read from bindings, not checked into source; local secret files are ignored.
- **Duplicate contributions:** idempotency keys prevent ambiguous retries from creating duplicate submissions.
- **Unsafe file handling:** original document uploads are rejected until a private R2 scanning/quarantine/deletion pipeline exists.
- **Stale/unpublished vector exposure:** every vector match is checked against current published/embedded D1 state before return.

## Cloudflare dashboard / owner actions still needed

1. Create staging and production Turnstile widgets and set each site's sitekey/secret.
2. Add dashboard WAF rate-limit rules for public write endpoints.
3. On staging, test real valid/invalid/expired/replayed/wrong-action/wrong-hostname Turnstile tokens and verify native rate-limit behavior.
4. Confirm that the staging Vectorize index and metadata indexes exist; run one genuine embedding/upsert/query round-trip with a published test essay.
5. Production D1, production Vectorize, Access policy, secrets, sender DNS and production deployment require separate owner authorization. None was changed here.

## Asset decisions and palette

No new photography, brand mark or AI-generated image was created. Two unused root-level photography files (`bhautik-patel-DWkI7bCokDU-unsplash.jpg` and `vlad-patana-rEiVsKrcvVE-unsplash.jpg`) were removed. The existing hero/page images remain; the site still needs owner-provided or specifically approved mission-specific TES photography before those are replaced. See `docs/ASSET_REQUIREMENTS.md`.

The existing accent palette in the branch is terracotta `#A34F36`, marigold `#D9A441`, rose `#96586B`, moss `#5B713F`, teal `#386E67` and plum `#775B82`. It is recorded here for owner review; do not add further colors or broaden their use without approval.

## Before/after Lighthouse

Not measured. No before/after scores exist; this requires a browser Lighthouse run against a built deployment at representative mobile and desktop sizes.

## Remaining manual acceptance

- 375/768/1024/1440/1920 responsive visual checks, including gutter guides and the full intro sequence.
- Home → inner page → home View Transitions check at 375px and 1440px.
- Keyboard-only testing of every combobox and all forms; screen-reader and WCAG 2.2 AA review.
- Browser console/network audit and internal-link sweep across every route.
- Contribution-form performance profiling and Lighthouse on desktop/mobile.
- Live staging Turnstile/WAF, Workers AI/Vectorize, Access and email-provider verification.

This PR is a verified source/build milestone. It is not a claim that all manual, performance, accessibility or live-provider acceptance tests have passed.
