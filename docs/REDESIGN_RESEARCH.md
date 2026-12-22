# The Essay Shelf — Redesign research

**Research date:** 21 December 2026  
**Scope:** Public experience, editorial discovery, reading, interaction, accessibility and compatibility with the existing Astro + Cloudflare Workers + D1 application.

## Executive direction

The redesign treats TES as a small literary publication with a searchable collection—not as a social network, admissions product or generic blog template. The core visual language is warm paper, espresso ink, restrained terracotta, olive and antique gold; the interaction model is mostly direct links and server-rendered pages, with a small amount of browser-local enhancement for saving, sorting, search-option narrowing and sharing.

The research supports four practical principles:

1. **The story is the product.** Typography, reading width and the essay itself must carry more visual weight than metadata or controls.
2. **Discovery should be visual but not noisy.** Use varied editorial compositions and clear pathways, without turning every result into an identical rounded card.
3. **A reader's own context matters.** No popularity rankings, admissions scores, fabricated counts, social feed or invented metadata.
4. **Motion and JavaScript are progressive enhancement.** The core public routes remain normal URLs and server-rendered pages; reduced-motion and no-JavaScript fallbacks remain meaningful.

## Research method and limitations

The research was a focused desk review of official platform and technical documentation plus live editorial publication references. It was not a formal usability study, controlled experiment, conversion test or performance benchmark. No claims about user preference, conversion lift or measured competitor performance are made.

The brief requested a closer inspection of Ferrari and Awwwards experiences. Direct inspection of those sites was not reliable in the available research environment because the pages did not return usable page content to the text browser. They are therefore retained as broad creative references only; this report does **not** claim to have verified specific interactions, layouts or performance from those pages. Instagram's logged-in product experience was also not treated as a technical source. Pinterest's own help material was used for the particular discovery and saving behaviors considered below.

## Editorial and discovery examples studied

### The Pudding — visual essays and voice

Source: <https://www.pudding.cool/about/>

The Pudding describes itself as a digital publication explaining debated cultural ideas through visual essays. Its editorial statement emphasizes using visuals when they inform the subject, making complicated topics more accessible, centering people's experiences, and allowing room for experimental formats. The useful lesson for TES is not to add graphics everywhere; it is to make visual treatment answer to the story. A student essay should not be covered with unrelated stock photography or decorative data graphics. A restrained typographic cover is more honest when no authorized image meaningfully represents the essay.

### The Washington Post — varied storytelling with restraint

Source: <https://www.washingtonpost.com/pr/2025/04/30/worlds-best-designed-digital/>

In its 30 April 2025 announcement of a Society for News Design award, The Washington Post reproduced the judges' praise for a combination of illustration, video, audio, graphics and typography, with attention to how readers engage across devices and the intention behind each piece. The relevant TES principle is a consistent editorial system that permits different visual weights when the content warrants them. It is not a reason to add video or heavy motion to a text collection.

### Pinterest — visual discovery and personal saving

Sources:
- <https://help.pinterest.com/en/guide/all-about-pinterest>
- <https://help.pinterest.com/en/article/discover-ideas-on-pinterest>

Pinterest's official guidance explains keyword search, suggested topics, ways to narrow results and the idea of saving discovered material for later. TES adapts only the useful interaction pattern: an immediately visible search, discoverable filters, pathways through subjects and other author-supplied metadata, and a saved reading list. It deliberately does not copy account-based feeds, recommendations based on behavioral profiles, messaging, comments, shopping or social follow mechanics. The TES reading list is local to the reader's browser.

### Ferrari and Awwwards — high-level references only

The brief names Ferrari and Awwwards-recognized sites as references for cinematic presentation and distinctive art direction. Those are useful aspirations, but the available crawler did not expose reliable page content for a responsible detailed audit. No specific observed design feature is attributed to either source in this report. TES's version of a more memorable introduction is deliberately lighter: a strong statement, the existing brand artwork, restrained transitions and a fast path to reading.

## Design anti-pattern checklist

Use this checklist in visual review and future contributions:

- [ ] No default purple/blue gradient backgrounds or generic SaaS hero blocks.
- [ ] No repeated rounded cards simply because a component library makes them easy.
- [ ] No fabricated visitor counts, featured rankings, testimonials, ratings or trend labels.
- [ ] No random stock image that implies a contributor's life, identity or experience.
- [ ] No cover photo unless the image is licensed, approved and appropriate to that essay.
- [ ] No decorative motion that delays reading, changes scroll behavior or blocks keyboard access.
- [ ] No oversized type used indiscriminately; the reading page prioritizes a comfortable measure.
- [ ] No icon where a clear text label is better.
- [ ] No metadata field displayed merely because it exists; author-chosen attribution and optional details are respected.
- [ ] No dependence on hover, custom cursor, or JavaScript to reach core content.
- [ ] No unbounded layout shifts from images without dimensions.
- [ ] No client-only navigation rewrite when normal document navigation serves the product better.

## Technical research and architectural decisions

### Astro on Cloudflare Workers

The current official Cloudflare Astro guide (updated 30 November 2026) describes Astro as a content-focused framework that minimizes client-side JavaScript and supports on-demand rendering in a Cloudflare Worker. It also describes islands as a way to add JavaScript only where interaction or personalization needs it. This aligns with TES's existing SSR/Worker/D1 arrangement and supports keeping the current framework instead of rewriting the application as a client-heavy SPA.

- Cloudflare Workers + Astro guide: <https://developers.cloudflare.com/workers/framework-guides/web-apps/astro/>
- Astro Cloudflare adapter guide: <https://docs.astro.build/en/guides/integrations-guide/cloudflare/>
- Astro server rendering: <https://docs.astro.build/en/guides/on-demand-rendering/>

The repository currently pins `astro` 7.5.2 and `@astrojs/cloudflare` 15.0.0. The installed dependency versions and package engine constraint were retained. The Astro build and adapter compatibility still require a real install/build using the project's required Node.js version; source-level configuration checks do not substitute for that build.

### Navigation and view transitions

Astro's official View Transitions guide documents native browser view-transition support and Astro's client-router option. TES keeps normal page navigation and the existing CSS `@view-transition { navigation: auto; }` progressive enhancement. It does not add Astro's ClientRouter, because that would introduce client-side lifecycle requirements and additional JavaScript without a demonstrated need for a text-first library. Unsupported browsers continue to navigate normally.

- Astro View Transitions: <https://docs.astro.build/en/guides/view-transitions/>
- MDN View Transition API: <https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API>

### Responsive imagery and the absence of an essay-image field

The current database schema has no essay-cover image association. The redesign therefore uses CSS-built typographic covers derived from true essay metadata instead of inventing an image relationship or running a schema migration that would require a full editorial upload/approval workflow. The existing brand artwork is still imported through `astro:assets` with explicit dimensions and meaningful alternative text where it conveys the identity.

If a future image-backed library is approved, images should be stored in a controlled, durable asset pipeline; use explicit dimensions, responsive renditions, sensible modern formats, lazy loading for below-the-fold images and eager priority only for the actual hero/LCP image. An optional image field must be designed together with editor authorization, consent, rights, image review, alt-text entry, deletion and migration/backfill rules.

### Accessibility

WCAG 2.2 is the chosen target reference. The redesign includes a skip link, semantic landmarks, an accessible navigation label, current-page indication, explicit form labels, visible keyboard focus, native buttons/links and reduced-motion overrides. These are implemented foundations, not a declaration of WCAG conformance. Manual keyboard, screen-reader, zoom and contrast verification remains necessary.

- W3C WCAG 2.2 Recommendation: <https://www.w3.org/TR/WCAG22/>

### Performance

The Core Web Vitals reference thresholds are LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1 at the 75th percentile. They are retained as target thresholds only. No field data or Lighthouse score has been gathered for this redesign, and the report must not imply otherwise.

- web.dev, Web Vitals: <https://web.dev/articles/vitals>

## Decisions made for TES

| Area | Decision | Why it fits TES |
|---|---|---|
| Visual identity | Ivory, parchment, espresso, terracotta, olive and restrained gold | Warm and literary without relying on a generic tech palette |
| Type | System-available editorial serif for display; readable system sans for interface/body | Distinct hierarchy without external font requests, font licensing or network dependency |
| Homepage | Brand introduction, featured essays, editorial principle, discovery invitation and invitation to contribute | Explains the publication before asking readers to explore or submit |
| Explore | CSS columns with typographic covers and a separate featured grid | Gives the collection a visual rhythm while retaining a source-ordered set of article links |
| Search and filters | GET form; combined query parameters; searchable option narrowing; visible removable filters; stable sort modes | Shareable URLs and native browser history, with graceful server-rendered behavior |
| Discover | Category, country, university and year links from actual published rows | No invented categories, counts, trends or popularity |
| Reading | Narrow reading measure, author attribution, read-time estimate, progress, save/share and related essays | Keeps the author's text central and adds only low-friction reading tools |
| Saved essays | Browser `localStorage`, no account, no server sync | A reading utility without collecting reader identity or behavior on the server |
| Motion | Existing native cross-document view-transition CSS; reduced-motion fallback | Gentle continuity without replacing MPA navigation |
| Infrastructure | Keep Astro, Worker, D1, public endpoints and admin separation | Avoids a needless platform rewrite and preserves current protections |

## Revisit conditions

Revisit this direction only when actual reader feedback, accessible-image assets, an editorial cover workflow, real performance data or a specific technical limitation supplies evidence. Do not add AI admission scoring, likes, comments, public submission data, account systems or popularity rankings under the banner of visual polish.
