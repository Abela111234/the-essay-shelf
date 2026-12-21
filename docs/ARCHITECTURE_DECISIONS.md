# Architecture decisions

## ADR-001 — Server-rendered publication

**Decision:** Keep the website server-rendered with small vanilla JavaScript enhancements. **Reason:** TES is a long-form reading library; SEO, initial load and text readability matter more than a client-heavy app. **Trade-off:** interactions remain hand-built and need regression tests.

## ADR-002 — Preserve a local reference adapter

**Decision:** Keep the working Node/SQLite adapter for local development, seeded fixtures and regression coverage. **Reason:** it is already executable and has meaningful tests. **Trade-off:** Node's `node:sqlite` API remains experimental and is not the production database.

## ADR-003 — Separate production Worker adapter

**Decision:** Add `worker/index.mjs` with async D1 operations rather than trying to import the Node DB adapter into Workers. **Reason:** the runtimes and binding APIs differ; an explicit adapter boundary is safer than runtime conditionals scattered through the code. **Trade-off:** both adapter paths need integration tests.

## ADR-004 — Let the Astro Cloudflare adapter own static asset routing

**Decision:** Use `@astrojs/cloudflare` 15 as the output adapter. Astro compiles `astro:assets` images and emits the static asset layer alongside the Worker; stable informational pages are prerendered and data/secret-dependent routes remain SSR. Do not hand-maintain a second `run_worker_first` routing table unless a future adapter constraint requires it. **Reason:** one build tool should own the Worker/asset manifest and routing contract; static files should bypass dynamic rendering and its CPU cost. **Trade-off:** actual generated bundle and routing still require `cf build`/workerd verification in a compatible environment.

Reference: https://developers.cloudflare.com/workers/static-assets/

## ADR-005 — D1 for the small relational dataset

**Decision:** Use D1 for submissions, staff, editorial events, public essays, contact/removal records and outbox. **Reason:** the model is relational, query patterns are simple, scale is intentionally modest, and the product avoids a separate server. **Trade-off:** SQL must be compatible with SQLite/D1 and transaction boundaries must use D1-supported batch behavior.

## ADR-006 — Separate private submissions from public essay projection

**Decision:** Store private submission and public essay in different records. **Reason:** public queries should not depend on remembering privacy predicates over a mixed table. **Trade-off:** publish/unpublish paths maintain two coordinated states.

## ADR-007 — Canonical content is pasted essay text

**Decision:** Require the text in the form; any future original document is supplementary. **Reason:** editorial review, search, accessibility and publishing need a canonical representation. **Trade-off:** document parsing is not part of first-release scope.

## ADR-008 — Text-only production submission at launch

**Decision:** Disable original document upload in the Worker path until a real malware scanner/quarantine pipeline is configured and verified. The local prototype's ClamAV path does not constitute production scanning. **Reason:** signature checks alone do not establish file safety. **Trade-off:** contributors paste text for the first release; uploads can be added after scanner, R2 and retrieval tests.

## ADR-009 — Cloudflare Access identity plus TES authorization

**Decision:** Cloudflare Access handles staff sign-in; the Worker verifies the JWT; D1 maps the identity to administrator/editor/reviewer. **Reason:** avoids bespoke password/session infrastructure in the production Worker. **Trade-off:** every environment must configure the Access app, issuer and audience; valid Access login does not imply a TES role.

Reference: https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/

## ADR-010 — Server-side Turnstile validation

**Decision:** Validate token through Siteverify, including hostname/action; fail closed. **Reason:** client widget alone is not protection. Tokens are single-use and expire after five minutes. **Trade-off:** contributor submission is unavailable until widget keys are configured.

Reference: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

## ADR-011 — Idempotency lookup precedes one-time challenge verification on retry

**Decision:** For a valid existing random idempotency key, return the previously stored receipt before asking Turnstile to validate the same token again. **Reason:** Turnstile tokens are single-use, and a contributor may retry after losing a successful response. **Trade-off:** the key must be unpredictable, and it is bounded/validated before use.

## ADR-012 — Resend transactional email outbox

**Decision:** Store encrypted notification intents in D1; send in a Cron-triggered queue worker; use a stable provider idempotency key. **Reason:** submission persistence must not depend on mail service availability. **Trade-off:** provider activation, domain verification and bounce monitoring remain external setup tasks.

## ADR-013 — Encryption key identifiers and key ring

**Decision:** Encrypt private Worker fields with AES-GCM and include a key ID in the envelope. Decrypt using the active key or an explicitly retained previous-key ring. **Reason:** rotation should not make existing data unreadable. **Trade-off:** previous keys must be retained until affected records are re-encrypted or deleted; key-loss recovery requires secure offline backup.

## ADR-014 — Bootstrap first administrator through one Access identity

**Decision:** A configured `BOOTSTRAP_ADMIN_EMAIL` can create the first administrator once, after a verified Access JWT matches that identity and no active admin exists. Remove the bootstrap secret immediately afterwards. **Reason:** initial setup does not require direct D1 SQL edits. **Trade-off:** Access policy must temporarily allow only the intended founder identity; this flow requires careful one-time use.

## ADR-015 — No R2 until uploads are enabled

**Decision:** Do not configure R2 in the text-only initial Worker release. **Reason:** no private documents are stored by the Worker, so an unused paid/storage binding creates cost and security surface without product value. **Trade-off:** upload activation requires adding private R2, scanning and authorized retrieval together.

## ADR-016 — No live activation during Stage A

**Decision:** No domain purchase, payment, account creation, DNS modification, remote D1 creation, secret upload or deployment. **Reason:** live activation requires separate user authorization.


## ADR-017 — Two-font editorial type system and derived 8 px spacing

**Decision:** Georgia is the only display family and is restricted to headings/wordmark. System UI sans is the only body family and is used for essay text, excerpts, metadata, controls and navigation. Use an eight-token 1.25 progression from 16 px. Body leading is 1.5 (24 px); one spacing unit is one-third of that line (8 px), and every margin/padding/gap derives from the spacing tokens. **Source rules:** Elite Typography / Type Scale (1.25 Major Third, clear display/body roles, 1.5–1.7 reading leading, 45–75 character measure); Elite Spacing Systems / 8 px Grid and Proximity; Blake Crosley / typography as structure, rhythm and hierarchy. **Trade-off:** the fixed 8px rhythm is stricter than a fully fluid spacing system; components may use token multiples at breakpoints, not arbitrary fluid values.

References: https://blakecrosley.com/guides/design ; https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/typography.md ; https://github.com/RSHVR/elite-web-design/blob/main/skills/elite-design-core/references/spacing-systems.md

## ADR-018 — Separate CSP for dynamic and prerendered responses

**Decision:** Dynamic Astro and Worker HTML responses use a fresh Web Crypto nonce and strict source allowlist; prerendered static pages use a restrictive `public/_headers` policy because static asset responses bypass request-time middleware. Both policies prohibit wildcard sources, `unsafe-inline` and `unsafe-eval`. **Source rules:** OWASP Content Security Policy Cheat Sheet / nonce-based strict CSP; Cloudflare Workers Static Assets / `_headers` only applies to static responses; dynamic Worker responses must set their own headers. **Trade-off:** maintain two policies and keep them aligned when external resources change.

References: https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html ; https://developers.cloudflare.com/workers/static-assets/headers/

## ADR-019 — Use fixed D1 statements with explicit binds for every value

**Decision:** Every production D1 `prepare()` statement is followed by `.bind(...)`, including constant visibility predicates. SQL text is fixed and no request fragment is appended/interpolated. **Source rules:** Cloudflare D1 Prepared Statements / bind runtime values; OWASP SQL Injection Prevention / parameterized query. **Trade-off:** slightly more verbose SQL calls, but the query audit can reliably reject interpolation and missing binds.

References: https://developers.cloudflare.com/d1/worker-api/prepared-statements/ ; https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html

## ADR-020 — Use current Cloudflare `cf` CLI secrets interface

**Decision:** The repository targets the Cloudflare `cf` CLI rather than a hand-written Wrangler configuration. Deployed secrets are supplied through `cf workers secrets update`, the current CLI equivalent of `wrangler secret put`; secret values never appear in `cloudflare.config.ts` or source. **Source rules:** Cloudflare Workers Best Practices / secrets; Cloudflare `cf` CLI reference / secrets update. **Trade-off:** build/deploy commands must be reverified against the pinned CLI version before activation.

References: https://developers.cloudflare.com/workers/best-practices/ ; https://developers.cloudflare.com/cf/wrangler/reference/


## ADR-021 — Cache public Access signing keys at the edge, not in mutable isolate globals

**Decision:** The Access verifier uses Cloudflare's fetch cache (`cacheTtl` 1800 seconds) for the public JWKS endpoint. It holds no mutable module-level request or user state. If the JWT `kid` is not present, it performs one cache-bypassing refresh (`cacheTtl: 0`) before rejecting. **Source rules:** Cloudflare Workers Best Practices / do not retain request-specific state in isolate globals; Web Crypto/JWT validation requires issuer-scoped signing key verification. **Trade-off:** each isolate still issues a fetch request, but the platform edge cache serves the public key set; a cache miss adds a network dependency.

References: https://developers.cloudflare.com/workers/best-practices/ ; https://developers.cloudflare.com/workers/runtime-apis/fetch/
