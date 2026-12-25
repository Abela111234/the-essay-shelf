# Rebuild research register — design, security and performance

**Original reference review:** 21 December 2026. **Current implementation update:** 25 December 2026. This is a source register, not a claim of third-party certification.

## Current implementation update — 25 December 2026

The Poetcore redesign and public endpoint hardening are in draft [PR #12](https://github.com/Abela111234/the-essay-shelf/pull/12). Branch-head Quality run [#126](https://github.com/Abela111234/the-essay-shelf/actions/runs/51699235668) passed: Astro diagnostics (47 files, zero errors/warnings/hints), 68 tests, configuration/design/D1 SQL audits, Cloudflare Worker build and migrations 0001–0003 against a disposable local D1 emulator.

The current public palette is warm paper `#F7F2E9`, surface `#EFE7DB`, warm ink `#352D29`, terracotta `#A34F36`, marigold `#D9A441`, rose `#96586B`, moss `#5B713F`, teal `#386E67` and plum `#775B82`. The hero-only fluid layer uses `@elementalfx/fluid@0.1.1`, loaded only on the homepage with pointer splats, low quality, idle pause/clear and reduced-motion/mobile/low-power fallbacks.

Public writes use action-bound server-side Turnstile for `tes_contribute`, `tes_match`, `tes_contact` and `tes_removal`. Named server-side schemas for submission, matching, contact and rights/removal reject unknown/repeated fields, invalid types and overlength. Native Workers rate limits protect submission/matching; D1 HMAC/IP limits remain a second layer. Native counters are approximate and location-local by default.

Still unverified: Lighthouse, route-by-route browser console/responsive checks, manual keyboard/screen-reader review, independent WCAG assessment, penetration/load testing and live provider/dashboard behavior. No Lighthouse score is claimed. Turnstile widgets/keys and WAF rules remain owner setup. Cloudflare generated an isolated PR preview; the changes have not been promoted to existing staging or production.

## Design references

| Source | Rule used | TES application |
|---|---|---|
| [Blake Crosley — Design Principles](https://blakecrosley.com/guides/design) | Typography as structure; modular scale; spacing/rhythm; whitespace; hierarchy; one primary action; WCAG AA contrast | Georgia + system UI, 1.25 type progression, 8 px derived rhythm, warm paper/ink base and restrained warm category accents |
| [GoodUI](https://goodui.org) | UI patterns should be informed by real controlled experiments, not taste presented as evidence | Use it as an experiment index; do not assert that any GoodUI pattern is proven for TES without an TES-specific experiment |
| [Shokunin Aesthetic Web skill](https://raw.githubusercontent.com/EliasOulkadi/shokunin/master/.pack/skills/aesthetic-web/SKILL.md) | Restraint, product/brand distinction, purposeful motion, system consistency | Public pages behave like a literary publication; admin remains a practical editorial tool; no ornamental gradients or excessive animation |
| [Elite Design Core](https://skills.sh/rshvr/elite-web-design/elite-design-core) | System thinking, whitespace, restrained hierarchy, accessibility and motion with purpose | Shared CSS design tokens and automated design audit |
| [Elite Typography](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/typography.md) | 1.25 Major Third, readable line height, 45–75 character line measure, two-family contrast | Eight-point type progression and constrained essay width |
| [Elite Spacing Systems](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/spacing-systems.md) | 8 px grid, proximity and a consistent spacing scale | `--space-unit` derives from body line-height; all vertical/horizontal margins, padding and gaps are tokens |
| [Elite Design Tokens](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/design-tokens.md) | Semantic color tokens, limited radius/elevation, motion and z-index tokens | Semantic colors, minimal borders, tokenized durations/easing |
| [Elite Visual Hierarchy](https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/visual-hierarchy.md) | Clear hierarchy, proximity, one primary CTA, restrained motion | Featured essay titles and primary browsing action have the highest emphasis |

GoodUI is intentionally not treated as proof that a specific TES layout will convert better. No TES A/B study has been conducted. The design choices are grounded in the cited design rules and the site's reader/contributor goals, not fabricated experiment results.

## Security references

| Source | Rule used | TES implementation |
|---|---|---|
| [OWASP Input Validation Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html) | Validate syntax and semantics, bound request size, use allowlists for enumerations | Server-side bounds for text/email/year/category/attribution, bounded request bodies and Turnstile Siteverify |
| [OWASP XSS Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html) | Output encode by context; avoid unsafe HTML sinks | Escaped HTML rendering and essay text output; no contributor HTML interpretation |
| [OWASP Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html) | Send CSP as a response header; prefer nonces/strict source allowlists; avoid permissive wildcards | Per-response Web Crypto nonce for dynamic responses, separate Cloudflare `_headers` static policy for prerendered pages, no unsafe-inline or unsafe-eval |
| [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) | Origin validation and anti-CSRF tokens for authenticated mutations | Exact Origin checks and double-submit token for admin writes |
| [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html) | Centralize, limit access, audit and rotate secrets | Cloudflare Worker secrets, previous encryption-key support, local secret files ignored by Git |
| [Cloudflare Workers best practices](https://developers.cloudflare.com/workers/best-practices/) | Use request-local variables, Web Crypto, supported APIs and compatibility settings | No per-request module-global mutable state; `crypto.getRandomValues` / Web Crypto; pinned compatibility date |
| [Cloudflare Workers Fetch API](https://developers.cloudflare.com/workers/runtime-apis/fetch/) | `cf.cacheTtl` controls the edge cache for outgoing fetch; TTL 0 expires immediately | JWKS public signing keys use Cloudflare edge cache; unknown `kid` triggers a cache-bypassing refresh |
| [Cloudflare Workers docs index](https://developers.cloudflare.com/workers/llms.txt) | Current machine-readable docs index for Workers topics | Used to locate and cross-check the current Worker guidance |
| [Cloudflare Workers secrets](https://developers.cloudflare.com/workers/platform/secrets/) and [cf CLI reference](https://developers.cloudflare.com/cf/wrangler/reference/) | Store values as Worker secrets; `cf workers secrets update` is the current `wrangler secret put` equivalent | No secret values in `cloudflare.config.ts`; exact commands documented in README and deployment runbook |
| [Cloudflare D1 prepared statements](https://developers.cloudflare.com/d1/worker-api/prepared-statements/) | Prepare SQL and `.bind()` runtime values | Fixed SQL statements; request values are bound; `scripts/audit-d1.mjs` rejects interpolated SQL |
| [Cloudflare D1 local development](https://developers.cloudflare.com/d1/best-practices/local-development/) | Use local D1 emulator by default; opt into remote bindings deliberately | `development` uses local D1; `staging` remote is explicit and isolated |
| [Cloudflare Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) | Client widget must be validated server-side; tokens are single-use | Worker Siteverify validation; retry receipt lookup precedes re-validating already-used token |
| [Cloudflare Turnstile CSP guidance](https://developers.cloudflare.com/turnstile/reference/content-security-policy/) | Restrict Turnstile script/frame/connect origins | Only `https://challenges.cloudflare.com` is allowed for Turnstile-related CSP directives |

### SQL rule

D1 values are never concatenated into query strings. The source audit covers `worker/index.mjs`, `src/lib/d1.ts` and `src/db.mjs`. Search/filter SQL uses a fixed statement and `.bind(...)`; LIKE metacharacters are escaped as literals. Migration files contain static SQL and are version-controlled. A test attempts SQL syntax through the university filter and confirms it cannot widen the result set.

## Astro and performance references

| Source | Rule used | TES application |
|---|---|---|
| [Astro Images](https://docs.astro.build/en/guides/images/) | Use `astro:assets`; local images can be optimized; explicit dimensions reserve layout space | Brand assets under `src/assets/brand`, Astro `Image`, width/height/alt on each use |
| [Astro View Transitions](https://docs.astro.build/en/guides/view-transitions/) | Native View Transitions; supports normal navigation and reduced-motion behavior | Small page-level transition; reduced-motion CSS override; no animation framework |
| [Astro Performance](https://docs.astro.build/en/guides/performance/) | HTML/CSS first; ship no client JS unless interaction needs it; prerender what can be static | Info pages prerender; D1 pages SSR; no hydrated UI framework; native `<details>` navigation requires no JavaScript; deferred site script appears only on routes with real form/reading interactions |
| [DeployHQ — Astro Performance Optimization](https://pagespeed.deployhq.com/guides/astro-performance) | Zero JS by default, hydrate only when needed, optimize images, cache build assets, defer third-party scripts | Static JS only for interactive functionality; Astro assets; Turnstile is loaded only on the contribution form |
| [web.dev — Core Web Vitals](https://web.dev/articles/vitals) | LCP, INP and CLS are the user-centric performance measures; good targets are evaluated at the 75th percentile | LCP/INP/CLS budgets recorded below; no score is claimed without a real Lighthouse/field run |

### Core Web Vitals targets

- LCP: **≤ 2.5 s**.
- INP: **≤ 200 ms**.
- CLS: **≤ 0.1**.

These are target thresholds at the 75th percentile, not measurements already achieved by TES. Lighthouse is not currently available in this workspace, and a production domain has not been deployed; no Performance/Accessibility/Best Practices score is claimed.

## Architecture and version verification

- Astro 7.5.2 and `@astrojs/cloudflare` 15.0.0 are pinned in `package.json`.
- The adapter uses `imageService: { build: 'compile', runtime: 'cloudflare-binding' }`.
- Cloudflare's current `cf` CLI is pinned at 1.4.0; this project does not use a Wrangler configuration.
- Node `.nvmrc` is 22.23.4; package engine requires `>=22.23.4`.
- `cloudflare.config.ts` separates development, staging and production modes. The local D1 emulator is the default for `cf dev`; staging remote access is explicit.

Historical note from the initial 21 December inspection: npm registry DNS resolution failed in that local shell. This has since been superseded by branch-head Quality run #126, which installed pinned dependencies, passed Astro diagnostics and project checks, built the Cloudflare Worker, and applied migrations 0001–0003 to an isolated local D1 emulator. Lighthouse and live browser/provider checks remain outstanding.
