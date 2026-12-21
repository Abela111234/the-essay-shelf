# Research register

**Reference date:** 21 December 2026. Research in this register was used to make current design, security, framework and performance decisions. Recheck version numbers and prices at activation.

## Design system and UI evidence

| Topic / source | Rule applied | TES implementation |
|---|---|---|
| [Blake Crosley — Design Principles](https://blakecrosley.com/guides/design) | 1.25 modular typography; 8 px rhythm; readable line measure; visual hierarchy; AA contrast | Eight type tokens from 16 px; body leading 1.5; spacing unit derived as one-third of 24 px; 48 rem reading measure; dark ink/paper/muted blue |
| [GoodUI](https://goodui.org) | Use actual A/B-test evidence to inform UI patterns; do not treat every pattern as universal | Used as an evidence catalogue only. No conversion claims and no claim that TES has run A/B tests |
| [Shokunin — Aesthetic Web skill](https://raw.githubusercontent.com/EliasOulkadi/shokunin/master/.pack/skills/aesthetic-web/SKILL.md) | Restraint, useful composition, human product character, avoid generic template styling | Kept approved hand-drawn bookshelf art, removed redundant ornament, preserved negative space and short natural copy |
| [Elite Design Core](https://skills.sh/rshvr/elite-web-design/elite-design-core) | Design systems, spatial rhythm, hierarchy, accessibility and motion restraint | Tokens in `public/css/site.css`; source audit in `scripts/audit-design.mjs` |
| [Elite typography reference](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/typography.md) | 1.25 Major Third; distinct display/body roles; 1.5–1.7 body leading; 45–75 character measure | Georgia display for headings; system sans for all reading text and UI; essay body 1.7 leading |
| [Elite design tokens reference](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/design-tokens.md) | Semantic tokens; spacing, motion and elevation tokens; avoid arbitrary values | Paper/ink/blue token palette, 8 px spacing token family, defined durations/easing |
| [Elite visual hierarchy reference](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/visual-hierarchy.md) | Hierarchy by scale, proximity, one primary action, motion as attention | Single dominant homepage action; restrained sections; CSS class-orphan audit |
| [Elite spacing systems reference](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/spacing-systems.md) | 8 px grid and proximity | All margin/padding/gap properties are checked for token use |

GoodUI is not treated as a design mandate or guarantee. Its A/B-tested patterns are useful hypotheses, but context and actual TES outcomes matter. No TES experiment has run.

## Application security

| Source | Rule applied | TES implementation |
|---|---|---|
| [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org) | Use purpose-specific security guidance, not ad-hoc implementation | Individual cheat sheets below are recorded as the source of each control |
| [Input Validation Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html) | Server-side syntax/semantic validation, allowlists, bounds | Required fields, limits, category/attribution allowlists, safe form parsing and request caps |
| [Cross-Site Scripting Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html) | Contextual output encoding; avoid unsafe HTML insertion | Escaped template output; contributed essay text is plain text; JSON-LD escapes `<`, `>` and `&` |
| [Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html) | Strict response-header CSP, nonces and source allowlists; avoid broad exceptions | Dynamic responses use per-response Web Crypto nonces; static prerendered files use a separate strict `_headers` policy; no `unsafe-inline`, `unsafe-eval` or wildcard source |
| [CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) | Origin checks and anti-CSRF tokens for authenticated writes | Exact Origin and Fetch Metadata checks; double-submit CSRF for admin mutations |
| [Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html) | Centralize secrets, restrict access, rotate and monitor | Cloudflare secret store; ignored local secret files; key IDs and previous-key ring |

## Cloudflare platform and D1

| Source | Finding applied | Verification status |
|---|---|---|
| [Workers Best Practices](https://developers.cloudflare.com/workers/best-practices/) | Keep secrets out of code/config; use Web Crypto; do not store request state in module globals | No module-level request/user state; Web Crypto and Cloudflare edge-cache use are source-checked/tested; no deployed Worker yet |
| [Workers documentation index](https://developers.cloudflare.com/workers/llms.txt) | Full index supplied for targeted documentation lookup | Consulted during architecture and current CLI/config work |
| [Cloudflare `cf` CLI / Wrangler reference](https://developers.cloudflare.com/cf/wrangler/reference/) | New CLI maps `wrangler secret put` to `cf workers secrets update`; remote resource commands require explicit identifiers | `cf` 1.2.0 pinned; not installed or run in this environment |
| [D1 Prepared Statements](https://developers.cloudflare.com/d1/worker-api/prepared-statements/) | Prepared SQL plus `.bind(...)`; D1 currently uses positional placeholders | All `worker/index.mjs` and `src/lib/d1.ts` prepared queries explicitly bind values; source audit checks for missing `.bind` |
| [Workers Fetch API](https://developers.cloudflare.com/workers/runtime-apis/fetch/) | `cf.cacheTtl` / `cacheEverything` control subrequest edge caching; TTL `0` expires immediately | Access public JWKS fetches use edge cache for 30 minutes; unknown `kid` forces a no-cache refresh; tests assert both options |
| [D1 local development](https://developers.cloudflare.com/d1/best-practices/local-development/) | Local D1 is the default; remote development is an explicit opt-in | `development` mode is local; staging is isolated and explicit |
| [Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) | Server-side validation, hostname/action checking, single-use tokens | Worker test harness mocks Siteverify; real keys not configured |
| [Access JWT validation](https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/) | Verify signature, issuer, audience, time and identity claims | Worker Access JWT tests use ephemeral RSA keys; no production Access app |
| [Workers Static Assets headers](https://developers.cloudflare.com/workers/static-assets/headers/) | `_headers` applies headers to static asset responses; Worker-generated responses must set headers themselves | `public/_headers` covers prerendered static pages; Astro middleware/Worker set headers on SSR/API/admin responses |

The Cloudflare CLI used by this repository is `cf`, not the older Wrangler executable. `cf workers secrets update <SECRET_NAME> --worker <WORKER_NAME>` is the currently documented equivalent of `wrangler secret put`. No secret value is committed to `cloudflare.config.ts` or source.

### SQL requirement

D1 query text is fixed. Runtime values—including the fixed `published` visibility predicate—are explicitly bound. Production query strings are not composed from request fragments. `scripts/audit-d1.mjs` checks for interpolated SQL, assembled where clauses, missing `.bind(...)`, and expected parameterized reviewer/browse scopes. D1 migration files are static schema SQL.

## Astro and performance

| Source | Rule applied | TES implementation / status |
|---|---|---|
| [Astro Images](https://docs.astro.build/en/guides/images/) | Use `Image` / `Picture` for local assets; width/height reserve layout space; use `src/assets` for transformed images | All authored visual assets under `src/assets/brand`; each Astro `Image` declares width, height and alt; audit rejects public/raw-image bypass |
| [Astro View Transitions](https://docs.astro.build/en/guides/view-transitions/) | Native view transitions with normal navigation fallback and reduced-motion support | CSS `@view-transition` and explicit reduced-motion overrides; no large animation library or client-side router |
| [Astro performance guidance](https://docs.astro.build/en/guides/performance/) | Server-first, static generation where possible, no client JS unless interactive | About/guideline/privacy/copyright/contact/404 prerender; DB pages SSR; one deferred script only on interactive pages |
| [DeployHQ — Astro Performance](https://pagespeed.deployhq.com/guides/astro-performance) | Zero JS by default; hydrate only interactive islands; optimize images; defer noncritical scripts | No hydrated UI framework; only small site script on interactive routes; Turnstile is limited to contributor flow |
| [web.dev — Web Vitals](https://web.dev/articles/vitals) | Evaluate LCP, INP and CLS at p75 | Budgets documented; not yet measured on a built or deployed site |

### Performance targets, not measured results

- LCP: **≤ 2.5 s**.
- INP: **≤ 200 ms**.
- CLS: **≤ 0.1**.

No Lighthouse Performance, Accessibility or Best Practices score is claimed. No field Core Web Vitals measurement has been performed.

## Version and execution constraints

- Astro `7.5.2`, Cloudflare adapter `15.0.0`, `cf` CLI `1.2.0`, TypeScript `5.9.3` are pinned in `package.json`.
- Node minimum is `22.22.0` (`.nvmrc`); the available runtime in this workspace is `22.16.0`.
- Npm registry DNS failed with `EAI_AGAIN`, so no dependency installation, lockfile generation, Astro check/build or `cf build` was possible.
- `node --test`, configuration, design, D1 and Python syntax audits ran without fetching packages.
- Cloudflare Access, D1, Turnstile and Resend were not activated. No remote resource, domain or deployment was created.
