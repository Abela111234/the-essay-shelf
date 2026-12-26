# Security controls and verification

## Security model

TES accepts anonymous public contributions and exposes published essays to anonymous readers. The administrative surface is separate and protected by Cloudflare Access plus server-side TES role checks. Original document upload is disabled in the production Worker until a genuine malware-scanning integration is available.

## Implemented controls

### Input validation and request handling

- Public submission, matching, contact and rights/removal requests pass through explicit server-side field schemas that reject unknown/repeated fields, non-string values in text fields and over-limit values. Field-specific semantic validation also checks email syntax, category/attribution allowlists, meaningful text, consent and year ranges.
- Request body size is capped before `formData()` parsing.
- Unsupported content types are rejected with 415; malformed forms return safe 400 responses.
- Idempotency keys prevent a retry after an ambiguous client response from creating a second submission.
- Honeypot checks, exact-Origin checks and server-side Turnstile Siteverify are implemented on all public write endpoints: submissions (`tes_contribute`), matching (`tes_match`), contact (`tes_contact`) and removal requests (`tes_removal`). Hostname and expected action are checked, and verification fails closed.
- Submissions and matching also use separate native Workers Rate Limiting bindings keyed by host, action and client IP. These native counters are approximate and location-local by default. D1's HMAC/IP counters remain as a second backstop; contact/removal use D1 rate limits plus Turnstile.
- Under-18 submissions are held from approval until an administrator records the additional permission check with an audit note.

### SQL injection prevention

- D1 query text is fixed; request data is passed to `.bind(...)`.
- No user-controlled fragments are concatenated or interpolated into SQL.
- Search terms are bounded and LIKE wildcards/backslashes are escaped.
- `scripts/audit-d1.mjs` audits the Worker and both data-access adapters.
- Integration tests attempt SQL syntax through the university filter and verify that it cannot widen query results.

### XSS prevention

- Contributor-provided text is rendered as text, not executable HTML.
- HTML strings are escaped at the output boundary.
- JSON-LD content escapes `<`, `>`, and `&` before insertion into its nonce-authorized data script.
- No inline style attributes, raw image tags or untrusted HTML insertion are used in Astro pages.

### Content Security Policy and browser headers

Astro middleware produces a fresh nonce with `crypto.getRandomValues()` for each request. The policy is a real allowlist, not a wildcard placeholder:

```text
default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none';
form-action 'self'; script-src 'self' 'nonce-{per-response}' https://challenges.cloudflare.com;
style-src 'self'; img-src 'self'; font-src 'self';
connect-src 'self' https://challenges.cloudflare.com;
frame-src https://challenges.cloudflare.com; manifest-src 'self'
```

The Worker fallback emits a restrictive policy for its server-rendered HTML and API routes. Prerendered static pages bypass Astro middleware and are served directly by Workers Static Assets, so `public/_headers` separately applies a static CSP (`default-src 'none'`, same-origin script/style/image/font/connect, no frames, and no inline-script allowance) plus browser security headers. This split is intentional: the dynamic policy may nonce a JSON-LD data script, while static pages have no inline script to authorize. The test suite checks both sources. Additional headers include `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, frame denial, COOP and CORP. HSTS and `upgrade-insecure-requests` are only added over HTTPS.

Turnstile's script, frame and Siteverify connections are limited to `https://challenges.cloudflare.com`. No wildcard, `unsafe-inline` or `unsafe-eval` is allowed by the Astro CSP.

### CSRF and origin protection

- Public write endpoints require an exact Origin match.
- Authenticated admin writes also require a double-submit CSRF value and exact Origin match.
- Cross-site fetch metadata is rejected where present.
- Session cookies in the local reference adapter are HttpOnly, SameSite Lax and secure in production mode; production staff identity is Access-backed.

### Authentication and authorization

- Cloudflare Access is used for the production staff identity boundary.
- JWKS public signing keys use Cloudflare edge fetch caching; the verifier keeps no mutable module-level request/user state. Unknown key IDs trigger one cache-bypassing refresh to handle key rotation.
- Worker validates the Access JWT signature using the tenant JWKS and checks issuer, audience, expiry, nbf/iat, email and subject.
- A valid Access identity is not sufficient: an active TES staff record and capability are required.
- Reviewer access is assignment-scoped; reviewers cannot see contributor email or perform editor/admin operations.
- Team actions and all consequential editorial changes are audited.
- The final active administrator is protected at application and database-trigger level.

### Cryptography and secrets

- Web Crypto is used for Worker cryptographic operations and secure random generation.
- Private data uses AES-GCM with authenticated envelopes and key identifiers.
- A previous-key ring allows controlled encryption-key rotation.
- No secrets are committed in source or Cloudflare configuration. `.dev.vars`, `.env`, `.secrets` and mode-specific secret files are ignored.
- Use `cf workers secrets update <SECRET_NAME> --worker <WORKER_NAME>` to provision deployed Worker secrets; never place secret values in `cloudflare.config.ts`.
- Keep old encryption keys until every record encrypted with them has been migrated or deleted; store key recovery copies separately from database backups.

### Upload policy

Production upload is rejected. The Worker has no R2 public bucket or document access route. Local Node PDF/DOCX quarantine and ClamAV gating exists only as a development reference and is not a statement that production malware scanning has been implemented.

## Automated checks

- `npm test`: Node reference and Worker adapter tests.
- `npm run check:config`: configuration, secrets-file boundary, strict CSP, mode separation and route checks.
- `npm run audit:design`: type/spacing/font role rules, reduced motion, no inline styles, raw image elements, public image bypasses or orphaned CSS/components.
- `npm run audit:d1`: fixed SQL/mandatory `.bind(...)` parameter-binding source audit.

Latest PR #15 Quality run 51883846636 passed 75 tests, Astro diagnostics, configuration/design/SQL audits, a Cloudflare Worker build and local D1 migrations 0001–0003. The live browser CSP, penetration and Cloudflare staging assessments remain outstanding. These do not replace a live browser CSP report-only review, penetration test or Cloudflare staging security assessment.

## Residual risks and verification still required

1. Staging D1, the staging Worker and staging Vectorize resource have already been provisioned in the existing project. Turnstile widgets/secrets, dashboard WAF rate-limit rules, production resources/Access, Resend and scheduled-trigger behavior still require owner configuration and live staging/production verification.
2. The pinned `cf` CLI dependency installed successfully in CI and `cf build --mode development` passed. A live `cf dev` workerd request/response session has not yet been run.
3. Native Worker rate-limit bindings are configured for submission and matching, with D1 backstops. They are approximate and location-local by default, not a globally exact counter. Dashboard WAF rate-limiting rules still need to be configured and verified against real traffic.
4. Workers Free CPU limits may be tight for some JWT, crypto and rendering requests. Measure staging requests before assuming Free is sufficient.
5. No independent penetration test, high-volume load test, formal WCAG 2.2 AA audit or Lighthouse score has been produced.
6. Production encryption keys and previous-key retention need restricted operational ownership and a tested recovery procedure.
7. File upload remains intentionally disabled until private R2 and a real scanner are implemented.

## Secret inventory

- `DATA_ENCRYPTION_KEY`: 32-byte base64 AES key.
- `DATA_ENCRYPTION_KEY_PREVIOUS`: comma-separated previous keys during rotation.
- `EMAIL_HASH_KEY`: independent HMAC key.
- `TURNSTILE_SECRET_KEY`: Siteverify credential.
- `RESEND_API_KEY`: email provider credential.
- `BOOTSTRAP_ADMIN_EMAIL`: one-time administrator bootstrap identity; remove after bootstrap.

`PUBLIC_BASE_URL`, `PUBLIC_INDEXING_ENABLED`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `TURNSTILE_SITE_KEY` and `EMAIL_FROM` are configuration values, not secret credentials. The Access audience is not a secret, but it must be correctly configured.
