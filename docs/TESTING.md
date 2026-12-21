# Testing and quality assurance

## Executed checks

| Command | Latest result | Purpose |
|---|---|---|
| `node --test` | 49 passed, 0 failed | 25 local reference tests + 24 Cloudflare Worker adapter tests |
| `node scripts/check-config.mjs` | Passed | Astro/Cloudflare config, mode separation, secrets boundary and routes |
| `node scripts/audit-design.mjs` | Passed | 1.25 type scale, two font roles, 8px derived spacing, motion, sized Astro images, orphaned CSS/Astro component audit |
| `node scripts/audit-d1.mjs` | Passed | Fixed SQL / bind policy check |
| `python3 -m py_compile scripts/backup.py scripts/restore.py` | Previously passed | Python backup/restore syntax |

Node reports an experimental warning for `node:sqlite`; it is used only in the local reference/test adapter.

## Test coverage

The existing 25-test Node suite remains intact. It covers migration constraints, encryption, the contribution path, anonymous attribution, upload validation/quarantine, Turnstile fail-closed behavior, origin/CSRF, private data handling, reviewer permissions, approval/publish separation, under-18 hold, sessions, role management, removals, SEO output, semantic form basics and the local HTTP server.

The 24 Worker tests cover D1 migration, rendered public routes, parameterized university filters and SQL injection attempts, local origins, health/robots/sitemap, staging indexing protection, text-only submission, Turnstile fail-closed, idempotency, no production file uploads, HEAD behavior, email templates, outbox idempotency, honeypots, Access JWT/role scope, first-admin bootstrap, editorial publication, key rotation, private encryption, static `_headers` CSP, Cloudflare edge-cached Access JWKS and forced unknown-`kid` refresh.

Worker tests execute the real D1 SQL migration using a SQLite-backed D1-compatible adapter. External Access JWKS, Turnstile Siteverify and Resend API calls are mocked. This checks application logic but is not the Cloudflare workerd runtime.

## Source audits

### Design audit

`node scripts/audit-design.mjs` checks:

- Eight exact type tokens in a 1.25 progression.
- Only the two intended font-family tokens.
- Font-size values reference the eight tokens.
- Body line-height and derived 8 px base spacing.
- Margin/padding/gap declarations use spacing variables or `0`/`auto` resets.
- Reduced-motion and view-transition support.
- No inline styles or raw `<img>` in Astro source.
- Each Astro `Image` uses explicit width, height and alt.
- No public image bypass or unreferenced image asset.
- Every Astro component is used.

This cannot determine whether all natural-language copy is rhetorically necessary. That still requires editorial review.

### SQL audit

`node scripts/audit-d1.mjs` scans production and reference data-access files for SQL in interpolated template literals and assembled where-clause fragments. It asserts fixed SQL text, rejects interpolated SQL and assembled predicates, and requires every production D1 `prepare()` statement (including constant visibility filters) to call `.bind(...)`.

## Not yet run

- `astro check` / Astro build: packages absent due npm registry DNS failure.
- `cf build`, `cf dev` workerd and Cloudflare deploy dry-run: `cf` package unavailable for installation.
- Real D1 migration, Access authentication, Turnstile verification, Resend delivery, Cron execution and R2: no external account/resources/credentials.
- Lighthouse and Core Web Vitals: no Lighthouse run. Do not infer a score from a successful source audit.
- Full screen-reader/keyboard audit and independent WCAG review: not completed.

## Running all checks after install

Use Node 22.22+ and install dependencies, then:

```bash
npm run check
```

The top-level script runs Astro type checking, the complete test suite, configuration audit, design audit and SQL audit.
