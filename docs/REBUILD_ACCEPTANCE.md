# Rebuild brief — line-by-line acceptance report

**Review date:** 21 December 2026  
**Evidence:** current source tree, `node --test`, `scripts/check-config.mjs`, `scripts/audit-design.mjs`, `scripts/audit-d1.mjs`.  
**Important:** source audits and adapter tests do not substitute for an Astro production build, Cloudflare workerd execution, Lighthouse, or live service verification.

| # | Required condition | Result | Evidence / remaining qualification |
|---:|---|---|---|
| 1 | Every font size traces back to the type scale | **Pass — source-audited** | Eight `--type-0` through `--type-7` tokens form an exact 1.25 progression from 16 px. All authored CSS `font-size` declarations must reference one of these tokens. `node scripts/audit-design.mjs` verifies it. Georgia is display-only; system UI is used for all reading/UI copy. |
| 2 | Every spacing value traces back to the base spacing unit | **Pass — source-audited** | `--body-line = 16px × 1.5 = 24px`; `--space-unit = --body-line / 3 = 8px`. Margin, padding and gap declarations are required to use spacing tokens or `0`/`auto` layout resets. The audit verifies this. |
| 3 | No unused/orphaned text, labels or leftover components | **Partial — source/layout audit** | Removed redundant quote mark, hero caption and placeholder band ornament. CSS class selectors are compared against source references; unused Astro components and unreferenced image assets are rejected. No orphaned CSS selectors/components were found. A static audit cannot prove every sentence is necessary; copy still needs a human editorial review before launch. |
| 4 | All secrets stored through the Cloudflare secret manager, none in source | **Pass for repository handling; production provisioning pending** | No production secret values are present in source/config. Local `.env` and `.dev.vars` are ignored; example files contain placeholders. Production credentials are to be provisioned through `cf workers secrets update` (current `cf` CLI equivalent of `wrangler secret put`) after authorization. Unit tests contain dummy values only. |
| 5 | Real CSP header is set and tested | **Pass — source and adapter-test verified; live Cloudflare response pending** | Dynamic Astro/Worker responses use a fresh Web Crypto nonce and strict allowlist. Prerendered static pages have a separate strict `public/_headers` CSP because static assets bypass request middleware. Tests assert both policies, nonce-to-JSON-LD matching, and absence of `unsafe-inline`, `unsafe-eval` and wildcard sources. Actual Cloudflare header delivery still requires `cf build`/workerd or staging. |
| 6 | All D1 queries are parameterized | **Pass — source-audited and harness-tested** | Query strings are fixed; every production `prepare()` has an explicit `.bind(...)`, including constant visibility predicates. The source audit checks all production prepared statements and the D1-compatible integration test exercises filter injection attempts. A real Cloudflare D1 instance has not been created. |
| 7 | Lighthouse Performance, Accessibility and Best Practices all score 90+ | **Not verified — no scores claimed** | Lighthouse was not run. Dependencies could not be installed and the current Node runtime is below the declared minimum. A live/deployed Lighthouse run is required; no score can be inferred from source checks or unit tests. |
| 8 | Every image uses `astro:assets` and has explicit width/height | **Pass for rendered website images — source-audited** | Every authored webpage image is imported from `src/assets/brand` and rendered with Astro `Image` including explicit width, height and alt text. No raw `<img>` in Astro pages and no image files in `public/`. The favicon URL is derived from the same imported asset. The local Node reference adapter serves legacy asset aliases only; it is not the production image path. |

## Verification run on this revision

```text
node --test                         49 passed, 0 failed
node scripts/check-config.mjs       passed
node scripts/audit-design.mjs       passed
node scripts/audit-d1.mjs           passed
python3 -m py_compile scripts/backup.py scripts/restore.py   passed
```

The Node test runner emits an experimental warning for `node:sqlite`; SQLite is confined to the local reference/test adapter, not production D1 runtime.

## External verification still required

- Install pinned dependencies using Node 22.22+; generate and review a lockfile.
- Run `astro check`, `cf build`, `cf dev` and inspect the generated Worker/assets with workerd.
- Test actual `_headers` behavior on the Cloudflare static asset path and CSP in a browser.
- Execute the reader/contributor/editor journeys in browser E2E.
- Run Lighthouse at mobile and desktop and verify Performance, Accessibility and Best Practices are each 90+.
- Run keyboard/screen-reader and independent WCAG review.
- Activate D1, Access, Turnstile and Resend only after explicit Stage B authorization; verify real service success/failure paths.

This acceptance report is intentionally candid: the source-level items above pass where stated, but the website is not certified or declared launch-ready until the external verification steps complete.
