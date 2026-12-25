# Research register

**Reference date:** 25 December 2026. Version-specific claims were checked against upstream package and Cloudflare documentation during this refinement. Recheck release status before future dependency updates.

## Design system and UI evidence

| Topic / source | Rule applied | TES implementation |
|---|---|---|
| [Blake Crosley — Design Principles](https://blakecrosley.com/guides/design) | Modular typography, readable line measure, visual hierarchy and accessible contrast | Existing type/spacing tokens remain in place; the new Poetcore layer adds warm paper/ink surfaces and does not alter the outer page container. |
| [GoodUI](https://goodui.org) | Treat tested UI patterns as evidence, not as universal rules | Used as an evidence catalogue only. No conversion claims and no TES A/B-test claim. |
| [Elite Design Core](https://skills.sh/rshvr/elite-web-design/elite-design-core) | Spatial rhythm, hierarchy, accessibility, restrained motion | Existing type scale and container system retained; warm hover/focus, staggered reveals and reduced-motion alternatives added. |
| [Astro Images](https://docs.astro.build/en/guides/images/) | Use `Image` / `Picture` for local assets; explicit dimensions and useful alt text | Existing photographs remain in `src/assets/photography`; brand images remain in `src/assets/brand`; decorative backgrounds use empty alt text intentionally. |
| [Astro View Transitions](https://docs.astro.build/en/guides/view-transitions/) | Native navigation continuity and reduced-motion support | Existing Astro router and CSS view transitions retained; fluid resources are destroyed on page swap. |
| [ElementalFX Fluid](https://github.com/iyerav42/elementalfx) | Hero-only pointer-reactive fluid; pause/clear, low quality, reduced-motion and offscreen support | `@elementalfx/fluid` is pinned to 0.1.1 and dynamically imported only on the homepage. The canvas uses a warm palette, low quality tier, pointer splats, 900 ms idle pause/clear and low-power/mobile/reduced-motion fallbacks. Upstream source was checked at the v0.1.1 main revision pushed 28 November 2026. |

GoodUI is not treated as a design mandate or guarantee. No TES experiment has run. The current homepage's asymmetric essay composition is retained inside the established outer grid. Existing licensed photography is retained pending original TES assets.

## Application security

| Source | Rule applied | TES implementation |
|---|---|---|
| [OWASP Input Validation Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html) | Validate syntax, semantics, allowlists and size server-side | Public submissions, matching descriptions, contact and rights requests use server-side bounded text/email/category/consent validation; client checks are only supplementary. |
| [OWASP XSS Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html) | Contextual output encoding; avoid unsafe HTML insertion | Contributor text is escaped in server-rendered templates and rendered as text; matching results use `textContent`. The only `innerHTML` match is a static repository-owned SVG icon, not user data. |
| [OWASP CSP Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html) | Strict response-header CSP, nonces and source allowlists | Dynamic responses use per-response Web Crypto nonces; static prerendered files use a separate strict `_headers` policy. Turnstile is the only external script/frame/connect allowance. No wildcard, `unsafe-inline` or `unsafe-eval`. |
| [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) | Origin checks and anti-CSRF tokens for authenticated writes | Public writes use exact-Origin checks; admin mutations use exact Origin and double-submit CSRF. |
| [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html) | Centralize secrets, restrict access and rotate | Sensitive values are expected from Worker secret bindings; local secret files are ignored. No Turnstile secret value is committed. |
| [Cloudflare Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) | Always verify tokens server-side; validate hostname and action | Server-side Siteverify is checked for `tes_contribute`, `tes_match`, `tes_contact` and `tes_removal`; failure is closed. Real widget keys remain dashboard configuration. |

## Cloudflare platform and D1

| Source | Finding applied | Verification status |
|---|---|---|
| [Workers Best Practices](https://developers.cloudflare.com/workers/best-practices/) | Keep secrets out of code/config; use Web Crypto; avoid request state in module globals | Worker cryptography and request handling remain in the Worker; public response headers are set at runtime. |
| [D1 Prepared Statements](https://developers.cloudflare.com/d1/worker-api/prepared-statements/) | Fixed SQL plus positional values passed through `.bind(...)` | Production Worker and D1 library statements use binding; `scripts/audit-d1.mjs` checks for interpolated SQL, assembled predicates and missing binds. |
| [Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | Native binding with namespace and simple limit/period; local counters are approximate and location-local by default | Separate native bindings: submissions 3/60 seconds and matching 6/60 seconds per IP per Cloudflare location. D1 HMAC/IP counters remain as a second backstop. Global scope is deliberately not required because it is account-entitled. |
| [Cloudflare Static Assets Headers](https://developers.cloudflare.com/workers/static-assets/headers/) | `_headers` applies to static asset responses; Worker/SSR responses set their own headers | `public/_headers`, Astro middleware and Worker response wrapper provide their respective header policies. |
| [Cloudflare Access JWT validation](https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/) | Verify signature, issuer, audience, time and identity claims | Access verifier and ephemeral-key tests exist; production Access application still requires account configuration. |

### SQL requirement

D1 query text is fixed. Runtime values—including constant visibility predicates in the D1 library—are explicitly bound. Production query strings are not assembled from request fragments. `scripts/audit-d1.mjs` checks for interpolated SQL, assembled where clauses, missing `.bind(...)`, and expected parameterized scopes. Static migration files are plain schema SQL.

## Astro, performance and runtime

| Source | Rule applied | TES implementation / status |
|---|---|---|
| [Astro Images](https://docs.astro.build/en/guides/images/) | Use transformed local `Image` / `Picture` assets with explicit dimensions and alt | Authored photographs are under `src/assets/photography`; brand assets are under `src/assets/brand`. Empty alt is limited to decorative photographic backgrounds. |
| [Astro performance guidance](https://docs.astro.build/en/guides/performance/) | Server-first; hydrate only where interaction is needed; defer noncritical scripts | Database-backed pages and public forms are SSR. The contact and rights forms are SSR so Turnstile keys remain runtime bindings. Only the homepage dynamically imports the fluid package. |
| [web.dev — Web Vitals](https://web.dev/articles/vitals) | Evaluate LCP, INP and CLS at p75 | Targets are LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1. No live field measurement or Lighthouse score is claimed. |

## Current verification limits

- Cloudflare dashboard actions remain outstanding: separate staging/production Turnstile widgets and keys, WAF rate-limiting rules, and real staging verification.
- Real Access, Resend, D1 and account-bound scheduled-trigger verification require authorized Cloudflare setup.
- Browser-console checks on every route, Lighthouse, full keyboard/screen-reader review, independent WCAG assessment, penetration testing and high-volume abuse testing have not been completed.
- No production deployment or merge was performed by this refinement.
