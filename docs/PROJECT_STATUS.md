# Project status

**Last updated:** 2026-12-21  
**Stage:** A — local engineering and source verification; no remote activation  
**Current build:** Astro/Cloudflare production target, local Node reference adapter retained  
**Current automated test result:** 49 passed, 0 failed

## Delivered product

- Astro public website with homepage, library, university/category/country/year filters, search, pagination and individual essay reading pages.
- Static About, Guidelines, Privacy, Copyright, Contact and 404 pages.
- Approved hand-drawn bookshelf assets preserved; WebP images live in `src/assets/brand` and use Astro `Image` with explicit dimensions/alt text.
- Design system: two font families, 1.25 scale, 8 px derived spacing unit, restrained paper/ink/blue palette, reduced-motion behavior and native view transitions.
- Account-free, text-only production contribution form with server validation, Turnstile Siteverify, idempotency, rate limits and consent version recording.
- Editorial dashboard with Access JWT verification, TES roles, reviewer assignment scope, internal notes, approval/publish separation, unpublish/removal, team management, audit and email outbox operations.
- D1 initial schema and indexes; separate private submissions and public essay projection.
- AES-GCM private-field encryption, key IDs and previous-key support.
- Resend outbox, five specific HTML/plain-text email templates, retry/idempotency and admin requeue.
- Strict dynamic/static CSP, CSRF and origin checks, input bounds, SQL parameter binding, Web Crypto, edge-cached Access JWKS without module-level request state, and source-level audits.
- Local Node/SQLite reference adapter and backup/restore tools for local QA.
- Development/staging/production Cloudflare modes, mode-specific D1, staging noindex/robots and deployment runbook.

## Actual verification

| Check | Result | Scope / limitation |
|---|---|---|
| `node --test` | **49 passed, 0 failed** | 25 Node reference tests + 24 Worker adapter tests |
| `node scripts/check-config.mjs` | Passed | Config structure, modes, secret boundary, CSP and Astro route checks; no Cloudflare resources accessed |
| `node scripts/audit-design.mjs` | Passed | Exact 1.25 scale, two font tokens and display/body role split, 8px derived spacing, reduced motion, sized/labelled Astro images, no inline styles/public image bypasses or orphaned CSS/Astro components |
| `node scripts/audit-d1.mjs` | Passed | Fixed SQL and bound parameter source audit across three data-access files |
| D1 migration | Passed in harness | Actual migration SQL executed in SQLite compatibility test harness; not a real Cloudflare D1 instance |
| SQL injection regression | Passed | University-filter SQL syntax attempt did not widen the result set; queries use fixed statements and bound values |
| CSP response checks | Passed in unit/integration tests | Dynamic per-response nonce + JSON-LD nonce match; static Cloudflare `_headers` policy independently asserted; not a live browser violation report |
| Local HTTP server | Passed in prior run | Actual Node server route/HEAD/security-header checks; not an Astro/Cloudflare runtime test |
| Local backup/restore | Passed in prior run | Isolated SQLite integrity check and foreign-key validation; does not prove D1 production recovery |
| Visual screenshots | Prior audit captured desktop/mobile renders | Those captures preceded the latest typography/CSP cleanup; a fresh browser run and Lighthouse are not available in this environment |
| `astro check` / Astro build | Not run | Dependencies are not installed; npm registry DNS failed (`EAI_AGAIN`) |
| `cf build` / workerd | Not run | `cf` package cannot be installed in current environment |
| Real D1/Access/Turnstile/Resend | Not run | Requires Cloudflare account and external credentials |
| Lighthouse scores / Core Web Vitals | Not measured | No Lighthouse run or public deployment; no scores claimed |

## Product and production state

| Feature | Classification |
|---|---|
| Public website and editorial reading templates | Implemented; reference route tests pass; Astro build still pending |
| Live search/filter/pagination UI | Implemented; Node + Worker D1-compatible harness tests pass |
| Individual essay pages and related essays | Implemented; Worker and reference tests pass |
| Production text submission | Implemented in Worker; integration-tested with mocked Turnstile and D1-compatible harness; awaiting live keys/D1 verification |
| Original document upload in production | Intentionally disabled |
| Local reference file quarantine | Implemented; local tests exist; not a production service |
| Authentication | Access JWT verification implemented; external Access app not configured |
| Authorization | Roles/capabilities and reviewer assignment scope implemented and tested |
| Email | Provider adapter/outbox/templates implemented; awaiting Resend key, verified sender and live delivery tests |
| Database | D1 schema and data-access implemented; migration tested in SQLite harness, no real D1 created |
| Image pipeline | Astro assets with explicit width/height/alt; build output not produced |
| Staging environment | Configuration prepared; no remote staging resources created/deployed |
| Production deployment | Not deployed |

## Environment blockers

- The available Node runtime was 22.16.0, below the declared `.nvmrc`/`engines` minimum of 22.22.0.
- Npm registry lookup failed with DNS `EAI_AGAIN`, so dependencies could not be installed.
- Browser navigation to a local HTTP server was blocked earlier by sandbox policy; prior screenshot files exist, but no fresh Lighthouse score is available.

## Remaining critical verification

1. In a network-connected environment with Node 22.22+, install pinned dependencies; run `npm run check`, `npm run cf:build` and `npm run cf:dev`.
2. Validate generated Worker assets, entry point, D1 binding types and runtime behavior using actual Cloudflare `cf` CLI/workerd.
3. Create separate staging D1, Access, Turnstile and Resend test configuration only after Stage B authorization.
4. Run staging end-to-end acceptance and D1 restore drill.
5. Conduct fresh visual review, Lighthouse mobile/desktop and accessibility audit in a permitted browser environment.
6. Obtain explicit activation authorization before domain purchase, secrets, DNS or public deploy.

No public launch readiness is claimed.
