# The Essay Shelf — redesign audit

**Audit date:** 21 December 2026  
**Baseline:** Uploaded repository snapshot matching `main` at `6a2986863190cc9a55f53f5eb12b8e83da7b0607`  
**Working branch:** `redesign/editorial-experience`

This audit compares the original tracked source with the redesign. It records issues found in source inspection and changes made. It does not invent browser defects: a source-level audit is not a substitute for checking the rendered site.

## Confirmed findings

| ID | Area / original location | Observed issue in baseline | Severity | Change in redesign | Verification |
|---|---|---|---|---|---|
| R-01 | `src/layouts/SiteLayout.astro` | Shared navigation exposed a small set of routes and did not provide a skip-to-content link. It lacked a first-class Discover or Saved destination. | Medium | Added Home, Explore, Discover, Our story and Saved, a visually distinct Contribute action, active-page state, labelled navigation and skip link. | Source inspection; project test suite and design audit. Browser keyboard test still pending. |
| R-02 | `src/pages/index.astro` | Homepage comprised a hero, intro strip, featured rows and one contribution band; no distinct principle or discovery section. | Medium | Re-composed homepage around an editorial introduction, featured essays, project philosophy, discovery invitation and contribution section. | Source inspection; 50-test suite. Visual browser comparison pending. |
| R-03 | `src/pages/essays/index.astro` | Filter controls were plain selects; no option-search fields, visible active-filter chips or sort selector. Search and filter parameters were already supported by the server. | High | Added searchable option narrowing, query suggestions, combined filters, individually removable active filter chips, reset path, page-size 12 and URL-preserving pagination. | Existing filter tests plus sorting regression; live query combinations and browser history remain to be checked in Astro/D1 staging. |
| R-04 | `src/lib/d1.ts`; `src/db.mjs` | Published-essay retrieval provided only recent-first ordering; no explicit oldest-first or title ordering option. | Medium | Added three fixed SQL query branches with deterministic secondary keys; implemented the same behavior in the local reference adapter. No SQL string is built from request input. | New regression test covers all three orderings and deterministic page slices; `audit:d1` passes. |
| R-05 | `src/components/EssayRow.astro`; original `public/css/site.css` | Essay previews were uniform text rows with no distinct editorial cover treatment. No essay-cover field exists in the current D1 schema, so a photo-grid assumption would have been unsafe. | Medium | Rebuilt the component as a typographic cover with metadata and actions. Replaced the public grid layout with columns and a separate homepage feature grid. No image field or migration was introduced. | Design audit passes. Image rights and rendered crop/overflow review remain pending for future approved imagery. |
| R-06 | `src/pages/essays/[slug].astro` | The essay page already included attribution, reading time, contributor note, removal-request form and related essays, but did not include a reading progress marker or local save/share controls. | Medium | Added a progress element, local Save control, Share control and status announcement while retaining the existing rights/removal form and author attribution. | Source inspection and automated existing route/escaping/security tests; browser clipboard/share/progress testing pending. |
| R-07 | No Saved or Discover route in baseline | Readers had no local reading-list page and no metadata-based discovery landing page. | Medium | Added `/saved` as a browser-local reading list and `/discover` from published database filter options. Added `/discover` to the public sitemap; `/saved` is `noindex`. | Source inspection; saved-state end-to-end test in a browser remains pending. No D1 writes or reader accounts added. |
| R-08 | `public/js/editorial.js` (new) | No common client behavior for saving, search-option narrowing, share fallback, or menu dismissal existed for the redesigned public UI. | Low | Added one small deferred progressive-enhancement script using DOM text nodes, guarded localStorage, Web Share/clipboard when available, and native controls. | `node --check public/js/editorial.js`; test suite. Browser behavior across browsers remains pending. |
| R-09 | `public/css/site.css` | Existing tokens and responsive rules were generic and did not match the new editorial composition; the original `.essay-grid` was a CSS grid, so adding `column-count` alone would not produce masonry columns. | High | Introduced updated palette, font role tokens, card/reading/navigation/page styles and explicit `display:block` for masonry; kept the homepage featured layout as grid. | Design audit passes; CSS layout rendering at required viewports not yet browser-verified. |

## Preserved areas and protected boundaries

The following were inspected in the supplied source and were intentionally not redesigned in this public-facing pass:

- `worker/`, `src/app.mjs`, `src/server.mjs`, `src/security.mjs`, `src/middleware.ts` and `src/pages/admin/*` privileged routing/authentication and authorization.
- D1 schema and all current migrations; no schema migration was added.
- Contribution consent, under-18 safeguards, idempotency, rate limiting, Turnstile verification, private email handling and encrypted submissions.
- Copyright/removal request route and the public removal form's endpoint and fields.
- CSP and Cloudflare security headers; no new third-party client library or external font request was introduced.
- Development, staging and production environment separation and their D1 bindings.

## Not established by this audit

The supplied environment did not allow a fresh Astro build or live Worker/browser session. This audit does not establish:

- That the Astro pages compile under the pinned dependencies or current Worker runtime.
- That visual composition, touch targets, text wrapping and mobile navigation are flawless at every viewport.
- That a screen reader announces all states as intended.
- That localStorage, Web Share and clipboard behavior works in all browsers or private browsing modes.
- That Cloudflare D1, Access, Turnstile or email provider behavior is correct in a live staging account.
- That Core Web Vitals meet target thresholds.

## Severity guide

- **High:** blocks or materially undermines a required core journey or risks inaccurate results.
- **Medium:** a missing or weak product experience that does not compromise protected data.
- **Low:** a supporting convenience or refinement.

## Verification commands

```bash
node --check public/js/editorial.js
npm test
npm run audit:design
npm run audit:d1
npm run check:config
```

Build and browser verification require the environment described in `REDESIGN_IMPLEMENTATION_REPORT.md`.
