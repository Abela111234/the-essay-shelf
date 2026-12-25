# Testing and quality assurance

## Latest verified CI run

**GitHub Actions Quality run #116** on PR #12, commit `f7a043947a65ea9f07da001a4b46f5a0f98644b4`, completed successfully on 25 December 2026.

[Open the CI run](https://github.com/Abela111234/the-essay-shelf/actions/runs/51697696590)

| Check | Latest result | Scope |
|---|---|---|
| Astro diagnostics | **47 files, 0 errors, 0 warnings, 0 hints** | Astro routes and components |
| Node test suite | **67 passed, 0 failed** | Reference app and Cloudflare Worker adapter |
| `scripts/check-config.mjs` | **Passed** | Cloudflare config, bindings, modes, route and security assertions |
| `scripts/audit-design.mjs` | **Passed** | Type scale, two font roles, 8 px rhythm, reduced motion, image rules, unused CSS/component checks |
| `scripts/audit-d1.mjs` | **Passed** | Fixed SQL strings and mandatory D1 parameter binding |
| `npm run cf:build` | **Passed** | Cloudflare CLI build in isolated development mode |
| Local D1 migration verification | **Passed: 0001, 0002, 0003** | Ephemeral local database; no live D1 was modified |

The full `npm run check` chain passed. The Cloudflare build completed, generated the SSR Worker/assets and optimized responsive imagery. The CI migration step used a fresh local D1 UUID and applied all three migrations successfully.

## Test coverage

The test suite covers migration constraints, private-data encryption, the contribution path, anonymous attribution, input bounds and email validation, Turnstile fail-closed behavior, exact-Origin/CSRF checks, private data handling, reviewer permissions, approval/publish separation, under-18 hold, sessions, role management, rights/removal requests, SEO output, semantic form basics and the local HTTP server.

Worker adapter tests cover rendered public routes, parameterized filters and SQL injection attempts, health/robots/sitemap, staging indexing protection, text-only submissions, Turnstile Siteverify, invalid action tokens, idempotency, production upload refusal, HEAD behavior, email templates/outbox idempotency, honeypots, Access JWT/role scope, first-admin bootstrap, editorial publication, removal state transitions, key rotation, private encryption, CSP headers, Access JWKS caching, native rate-limit rejection and the protected Worker copyright fallback.

Worker tests execute the D1 SQL migrations through a SQLite-backed D1-compatible adapter. External Access JWKS, Turnstile Siteverify and Resend API requests are mocked. This verifies application logic, not live Cloudflare services.

## Source audits

Each public write endpoint is checked against a named server-side form schema (`submission`, `matching`, `contact`, `removal`) before its semantic field validators run. The schemas reject unrecognized and repeated fields, invalid field types and over-limit values. Regression tests verify unknown/repeated fields are rejected without persistence.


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

It cannot determine whether every sentence or every visual gap is editorially necessary. That still needs human review.

### SQL audit

`node scripts/audit-d1.mjs` scans production and reference data-access files for SQL in interpolated template literals and assembled where-clause fragments. It rejects interpolated SQL and assembled predicates, and requires every production D1 `prepare()` statement (including constant visibility filters) to call `.bind(...)`.

## Not yet verified

- Lighthouse Performance, Accessibility, Best Practices or SEO scores: **not run**. No before/after score is claimed.
- Real-browser console and network checks on every route: not run.
- Live Turnstile Siteverify with real staging/production keys: not run; test requests use a mocked Siteverify service.
- Real WAF rule behavior, high-volume abuse/load tests, Access, Resend delivery and scheduled trigger behavior: require staging/account verification.
- Actual `cf dev` request handling against workerd: not run. The Cloudflare build itself did pass.
- Manual keyboard/screen-reader review, independent WCAG 2.2 AA review and penetration testing: not completed.

## Re-running the checks

Use Node 22.23.4 or newer and install dependencies:

```bash
npm install
npm run check
npm run cf:build
```

The top-level `npm run check` runs Astro diagnostics, the complete Node test suite, Cloudflare/config assertions, the design audit and the SQL audit. The CI workflow separately builds the Cloudflare Worker and verifies migrations against a disposable local D1 database.
