# Known issues and unverified work

## Blocking verification before staging approval

- The current environment has Node `v22.16.0`, while the repository requires Node `>=22.23.4`.
- npm registry lookup failed (`EAI_AGAIN registry.npmjs.org`); package dependencies could not be installed.
- Astro `check`/build, Cloudflare `cf build`, `cf dev` and actual workerd execution are not verified for the redesign branch.
- No browser inspection of the new Astro output has been completed. Responsive layout, CSS columns, featured grid, menu behavior, text wrapping and overflow require fresh visual review.
- `localStorage`, share-sheet, clipboard fallback, cross-tab update, menu dismissal and reading-progress behavior need browser tests.
- No full keyboard-only, screen-reader, zoom or independent WCAG 2.2 AA assessment has been completed.
- Lighthouse Performance/Accessibility/Best Practices and Core Web Vitals have not been measured. No scores or p75 vitals are claimed.
- Live D1 search/filter/sort behavior, Access, Turnstile Siteverify, Resend delivery, Worker limits, logs and D1 recovery still require staging tests.

## Public experience caveats

- Explore masonry is CSS-column based and the home page has a separate featured grid. Browser layout and focus order still need real viewport inspection.
- Search/filter/sort use server-rendered GET navigation. This intentionally retains native URLs/history and fallback behavior; it does not yet update result sets through an in-place fetch.
- Search suggestions use a `datalist`; browser rendering and keyboard selection vary, so a manual cross-browser usability pass is still needed.
- The Saved page uses browser `localStorage`. It does not synchronize across devices, is cleared when browser storage is cleared, and may be unavailable in restricted/private modes. The script handles storage exceptions, but this should be exercised on target browsers.
- Web Share and clipboard support varies by browser, origin and permissions; the fallback status must be tested manually.
- CSS-column order is based on source order, but the visual composition should be checked with assistive technology and keyboard navigation.
- Fonts are system stacks, not bundled fonts. Rendering differs by OS; check Android/Windows/macOS and adjust if typography shifts materially.
- The first release intentionally uses typographic essay covers. No cover-image association is present in the D1 schema, and there is no image-rights review/upload path.
- A branded blocking loader was deliberately not added. The site reaches content directly rather than simulating loading time.

## Deliberately unavailable in the first public release

- Original document uploads remain disabled in the Cloudflare submission endpoint until private storage, scanning, quarantine, controlled retrieval, retention and deletion are implemented and verified together.
- No reader accounts, comments, likes, paid memberships, messaging, AI essay scoring, admissions predictions, university rankings or public popularity rankings.
- No infinite scroll or client-side router; the collection retains server-rendered pages and URL-backed navigation.

## Security and operations still requiring staging proof

- No Cloudflare account, remote staging D1, Access application, Turnstile widget, Resend sender or production secret has been configured by this redesign work.
- Real D1 migration semantics, backup/restore, concurrent admin transitions, outbox claiming, Access allow/deny, Turnstile replay/hostname checks and Resend delivery/retry behavior require staging verification.
- Production resources, production D1, secrets, domain routing and DNS were not changed.

## Maintenance notes

- Local Node reference adapter uses experimental `node:sqlite`; do not treat it as production persistence.
- Keep SQL statements fixed and bind all dynamic values. Run `npm run audit:d1` when touching data access.
- Keep `public/_headers`, dynamic CSP middleware and Worker security headers aligned; do not add `unsafe-inline`, `unsafe-eval`, wildcards or unreviewed third-party scripts.
- If adding cover images later, require a complete author permission and editorial review workflow, safe storage, derivatives, alt text and deletion lifecycle before schema changes.
- Reassess D1 rate limiting only in response to measured abuse or real traffic.
