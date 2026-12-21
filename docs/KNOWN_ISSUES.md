# Known issues and unverified work

## Blocking production verification

- The available runtime is Node 22.16.0; this project requires Node 22.22.0 or newer for the reviewed Astro 7.5 / `cf` CLI toolchain.
- The npm registry could not resolve (`EAI_AGAIN registry.npmjs.org`). `node_modules` and `package-lock.json` are therefore absent. Astro type-check/build and `cf build` have not been executed in this environment.
- Cloudflare's current `cf` CLI 1.2.0 is pinned in `package.json`, but could not be installed here. Real `cf dev`/workerd compatibility, Worker bundle size, CPU time and D1 binding generation are not verified.
- No Cloudflare account, remote D1 databases, Access application, Turnstile widget, Resend sender or production secrets have been configured. No remote resources have been created and no deployment has happened.
- Real D1 migration semantics, scheduled execution, Access allow/deny, Turnstile Siteverify replay/hostname checks, Resend delivery/retries and D1 export/restore still require staging verification.
- Lighthouse Performance, Accessibility and Best Practices have not been measured. No score of 90+ is claimed. Current Core Web Vitals have not been measured in the field.

## Deliberately unavailable in the first public release

- Original document uploads are disabled in the Cloudflare submission path. They remain rejected until private R2, a real malware scanner, quarantine, authorized retrieval, deletion and retention behavior are implemented and verified together.
- No reader accounts, comments, likes, paid memberships, AI scoring, admission predictions or native application.

## Additional QA still required

- Fresh browser inspection of the built Astro site at mobile, tablet and desktop widths; previous screenshots were captured before this final typography/CSP pass.
- Lighthouse runs on representative public routes and a separate authenticated admin audit.
- Full keyboard-only and screen-reader journey review, and an independent WCAG 2.2 AA assessment.
- Load/concurrency tests, race testing for editorial transitions/outbox claiming, and independent penetration testing.
- Full D1 Time Travel and export/restore drill with key-ring recovery.
- Domain availability, registrar payment options, external account registration and current service prices at activation.

## Maintenance notes

- The Node reference adapter uses experimental `node:sqlite`; it is for local tests only, not production persistence.
- Local SQLite migrations and D1 migrations are separate. Update both intentionally and add tests for both whenever the schema changes.
- D1 query text must remain static; all user-selected values are passed through `.bind(...)`. `npm run audit:d1` enforces the current source convention.
- D1-backed rate limiting is intentionally simple. Reassess a stronger limiter only if measured abuse or volume warrants a Durable Object or another dedicated control.
