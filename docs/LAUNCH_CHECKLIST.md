# Launch checklist

## Source and local engineering

- [x] Public Astro website routes and responsive CSS design system.
- [x] Essay library with query search, category, university, country and year filters, pagination and individual reading pages.
- [x] Account-free, text-only contribution flow with consent, validation, action-bound Turnstile server-verification path, native Workers IP rate limiting, D1 backstop and idempotency.
- [x] Action-bound Turnstile Siteverify on matching, contact and rights/removal public writes.
- [x] Separate native Workers Rate Limiting bindings for submissions and matching; D1 backstops retained.
- [x] Access JWT integration path and server-side TES roles/assignment permissions.
- [x] Reviewer assignment, notes, editorial state machine, approval/publish separation, unpublish and removal workflow.
- [x] D1 schema, migrations and parameterized query layer.
- [x] Private-field encryption, AES-GCM key identifiers and previous-key ring.
- [x] Resend outbox adapter, HTML/plain-text templates, retries and admin requeue path.
- [x] Strict nonce-based CSP for dynamic HTML plus strict Cloudflare `_headers` CSP for prerendered static pages; no `unsafe-inline`/`unsafe-eval`.
- [x] Three Cloudflare CLI modes: local development, non-indexed staging and production.
- [x] 75 automated tests pass in CI (Quality run 51883846636, 2026-12-26).
- [x] Base design-token/source audit passes (type scale, core spacing/font roles, image/orphaned-class/component hygiene).
- [x] D1 SQL source audit passes; every production prepared query binds values.
- [x] Astro diagnostics passed in CI (no errors blocking the build).
- [x] `cf build --mode development` and isolated local D1 migration checks 0001–0003 (CI).
- [ ] `cf dev` / workerd HTTP execution and live Cloudflare asset/header route validation.
- [ ] Fresh browser visual review and full reader/contributor/editor E2E.
- [ ] Tokenize the remaining legacy declarations in `experience.css`, `homepage.css`, `photography.css`, `poetcore.css`, `premium-experience.css` and `visual-refinements.css`; current design audit covers only `site.css` and `redesign.css`.
- [ ] Lighthouse mobile/desktop scores: Performance 90+, Accessibility 90+, Best Practices 90+; no results have yet been measured.
- [ ] Keyboard-only, screen-reader and independent WCAG review.
- [ ] Worker CPU/bundle size and load/concurrency testing.
- [ ] D1 real migration, export/restore and key-ring recovery test.

## External activation — only after explicit authorization

| Task | Payment | Account/credentials | DNS or internet exposure | Explicit authorization |
|---|---|---|---|---|
| Purchase `theessayshelf.org` or alternative | Yes | Registrar/payment | Domain registration | Required |
| Create Cloudflare remote D1 | No standalone setup fee expected; recheck plan | Cloudflare account | Remote database | Required |
| Build/deploy staging Worker | Usage/plan dependent | Cloudflare account | Staging endpoint | Required |
| Configure Access application | Verify plan/limits at activation | Cloudflare account and team identities | Protects admin routes | Required |
| Configure Turnstile | Free tier currently listed; recheck | Cloudflare account | Public challenge | Required — create staging/production widgets, sitekeys and secrets for tes_contribute, tes_match, tes_contact and tes_removal |
| Configure dashboard WAF rate limits | Plan-dependent; recheck | Cloudflare account | Edge abuse/cost protection | Required — rules for /api/submissions, /api/match, /api/contact and /api/removal-requests |
| Verify Resend sender | Depends on volume/provider plan | Resend account/API key | SPF/DKIM/DMARC DNS | Required |
| Configure production secrets | No separate fee | Sensitive credential values | Worker secret store | Required |
| Modify public DNS and deploy production | May incur usage/domain fee | Registrar and Cloudflare accounts | Public website | Required |

## Final go/no-go

Do not open public contributions until Astro build, `cf`/workerd validation, real D1 migration and restore, Access allow/deny, Turnstile success/failure/replay, Resend send/retry, Lighthouse, browser E2E, keyboard/mobile, security and backup reviews are complete. Stage A is not a public launch approval.
