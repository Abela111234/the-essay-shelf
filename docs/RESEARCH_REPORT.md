# Technical research report

**Current update:** 25 December 2026. The initial architecture research below dates from 21 December and remains background, not a description of the latest visual/security state.

## Current refinement decisions

- **Poetcore palette:** warm paper `#F7F2E9`, surface `#EFE7DB`, warm ink `#352D29`, terracotta `#A34F36`, marigold `#D9A441`, rose `#96586B`, moss `#5B713F`, teal `#386E67`, plum `#775B82`. The outer container and existing asymmetrical 12-column essay composition remain unchanged.
- **Fluid hero:** `@elementalfx/fluid@0.1.1` is lazy-loaded on the homepage only. It is configured for a low-quality, warm-color background simulation that pauses and clears when pointer activity stops; it is skipped for reduced motion, coarse pointers, small viewports and detected low-power devices. Its upstream source and API were inspected before selection.
- **Public abuse protection:** Turnstile Siteverify checks `success`, hostname and action on all public writes: `tes_contribute`, `tes_match`, `tes_contact`, `tes_removal`. Matching cannot reach Workers AI until a valid `tes_match` token is verified.
- **Rate limiting:** separate native Workers Rate Limiting bindings protect submission and matching, with D1 HMAC/IP counters retained as a second backstop. Native counters are approximate and location-local by default; dashboard WAF rules remain owner configuration.
- **CSP:** the strict existing policy remains in place. ElementalFX sets individual canvas style properties rather than a style attribute string; no `unsafe-inline` exception was added.
- **Photography:** current licensed photos remain. No generated “authentic” stock scenes were introduced; original TES photography is requested separately.

## Current verification

[GitHub Actions Quality run #123](https://github.com/Abela111234/the-essay-shelf/actions/runs/51698900473) passed on 25 December 2026:
- Astro diagnostics: 47 files, 0 errors/warnings/hints.
- Node tests: 68 passed, 0 failed.
- Config, design and D1 SQL audits passed.
- Cloudflare Worker build passed.
- Migrations 0001–0003 passed against a disposable local D1 database.

Lighthouse, real-browser console checks, live Turnstile/Access/Resend/WAF behavior, independent accessibility review and penetration/load testing remain unverified. No Lighthouse score is claimed. The PR is draft and unmerged; only an isolated Cloudflare PR preview was generated, not a staging or production promotion.

---

## Initial architecture research — 21 December 2026

## Rendering and routing

- Static: About, Guidelines, Privacy, Copyright, Contact and 404. These pages do not need D1. They receive a strict static CSP from `public/_headers` because static asset responses do not execute Astro middleware.
- SSR: homepage, essay browse/search, individual essay pages, contribute, sitemap, health, API and admin. They receive response-time headers from middleware or the Worker, including a fresh Web Crypto CSP nonce for JSON-LD.
- Client JavaScript: one small deferred script is included only on interactive routes (contribution and individual essay pages). The menu uses native `<details>` and does not require a JavaScript toggle.
- Images: approved brand assets live in `src/assets/brand` and are rendered with Astro `Image`, explicit dimensions and alt text. No local stock photographs or public-folder image bypasses.

## Design decisions tied to source rules

1. **Two type roles:** Georgia is reserved for headlines and display marks; system UI sans is used for all paragraphs, essay text, excerpts, metadata and controls. This follows the user’s display/body separation requirement and Elite Typography / Font Pairing, which recommends serif headlines with sans body.
2. **Type scale:** 16 px base, ratio 1.25, eight authored tokens. This follows Blake’s 1.25 Major Third guidance and Elite Typography / Type Scale. `scripts/audit-design.mjs` verifies exact adjacent ratios and token-only font sizing.
3. **Spacing:** body leading is 1.5 × 16 px = 24 px; one-third is the 8 px base unit. Every authored margin/padding/gap value references the space token family. This follows Blake’s rhythm guidance and Elite Spacing Systems / 8 px Grid and Proximity.
4. **Color:** paper and ink are dominant, surfaces secondary and muted blue is the only brand accent. Contrast and action hierarchy follow Blake’s color/hierarchy guidance and Elite Color Theory / semantic tokens.
5. **Composition:** the approved bookshelf identity is preserved. Redundant quotation ornament, an unnecessary caption and placeholder TES decoration were removed. This follows Shokunin’s Restraint Over Excess and Elite Visual Hierarchy / one primary action, proximity and whitespace.
6. **Motion:** native page transitions and short CSS entrance/focus/press feedback; no animation library, perpetual movement or parallax. Reduced-motion preference disables transitions and reveals. This follows Elite Intentional Motion and Astro’s native View Transitions guidance.

GoodUI is referenced as a catalogue of controlled experiment patterns, not as an automatic answer. TES has not run A/B testing; no evidence of higher conversion is claimed.

## Security model and platform alignment

- OWASP Input Validation: bound request bytes, validate field syntax/ranges and allowlist category/attribution/status values.
- OWASP XSS Prevention: encode output by context; treat essays as text; escape JSON-LD and never accept executable contributor HTML.
- OWASP CSP: response-header policies with strict source lists and Web Crypto nonces on dynamic HTML; static prerendered assets use a dedicated restrictive `_headers` CSP. Neither policy uses `unsafe-inline`, `unsafe-eval` or wildcard sources.
- OWASP CSRF: exact Origin and fetch metadata checks; double-submit token for staff mutations.
- OWASP Secrets Management and Cloudflare Workers best practices: secrets stay in Worker secret storage; runtime cryptography and random values use Web Crypto; per-request data remains local to the request, never mutable module global state. Access public JWKS keys use the Workers Fetch edge cache with a forced refresh for unknown `kid`.
- D1 prepared statements: every production `prepare()` in `worker/index.mjs` and `src/lib/d1.ts` is followed by `.bind(...)`; user-provided values are never added to SQL text. The visibility constant is also bound. `scripts/audit-d1.mjs` enforces this.
- Cloudflare `cf` CLI: current equivalent of `wrangler secret put` is `cf workers secrets update <NAME> --worker <WORKER_NAME>`. No secrets are configured in `cloudflare.config.ts`.

## Why production uploads are disabled

The public production path accepts essay text. Original documents remain disabled because the production private-object storage and malware-scanning pipeline has not been connected or tested. The local Node reference adapter’s ClamAV hook is not treated as proof of production scanning. Adding R2 without scanner, quarantine, private retrieval, deletion and recovery as one complete flow would create risk without being required to publish essays.

## Runtime and cost caveats

D1 is an adequate relational store for the anticipated modest dataset, but the real Cloudflare CPU use of SSR, Access JWT verification and cryptography has not been measured. Free-tier suitability cannot be claimed until a private staging deployment is permitted and request CPU/usage is observed. Email, Turnstile and Access require account-level configuration and real credentials.

## Initial local execution snapshot — 21 December 2026 (superseded)

During the first inspection, the local shell had Node 22.16.0 (below the repository's declared 22.23.4 minimum) and npm registry DNS returned `EAI_AGAIN`. That was an environment-specific blocker at the time, not the current branch verification state.

The later branch-head Quality run [#126](https://github.com/Abela111234/the-essay-shelf/actions/runs/51699235668) installed dependencies, passed Astro diagnostics (47 files, no errors/warnings/hints), passed all 68 tests, passed config/design/D1 SQL audits, built the Cloudflare Worker and verified migrations 0001–0003 against an isolated local D1 emulator. Lighthouse, real-browser request/console checks and live Cloudflare/email integrations remain outstanding.

For current sources and per-topic notes, see [`RESEARCH_REGISTER.md`](RESEARCH_REGISTER.md) and [`REBUILD_RESEARCH.md`](REBUILD_RESEARCH.md).


## Design rules applied to the implementation

- **Two-font role split:** Georgia display for headlines/wordmark; system UI sans for all paragraphs and essay reading. This applies Elite Typography's serif/sans role contrast and the brief's two-font maximum.
- **1.25 type progression:** all eight font tokens are powers of 1.25 from a 16 px base (Elite Typography / Major Third).
- **8 px spacing unit:** body 16 px × 1.5 line-height = 24 px; the base space is one-third of a body line (8 px). All margins, padding and gaps use token multiples (Elite Spacing Systems / 8 px Grid and Proximity).
- **Restraint:** redundant ornaments were removed; the approved bookshelf asset remains the one distinctive illustration. This applies Shokunin's restraint/purposeful design and Elite's Whitespace Confidence.
- **GoodUI:** the catalogue informs pattern research, but TES has not run controlled experiments; no conversion result is claimed.

## Security rules applied

- **CSP:** nonce and strict allowlist for dynamic HTML; strict static `_headers` policy for prerendered pages (OWASP CSP; Cloudflare Static Assets headers).
- **D1:** fixed query strings and `.bind(...)` for every value (Cloudflare D1 Prepared Statements; OWASP SQL Injection Prevention). The source audit checks every production `prepare()` call.
- **Secrets:** Worker secret store only; local `.env` and `.dev.vars` ignored; no secret values in config/source (Cloudflare Workers Best Practices; OWASP Secrets Management).
- **CSRF/XSS/input validation:** exact Origin and anti-CSRF checks, bounded/allowlisted server validation, contextual output encoding and no untrusted HTML interpretation (OWASP CSRF, Input Validation and XSS Prevention).
