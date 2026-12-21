# TES design system — rebuild specification

## Direction

The public website is an independent literary publication, not a SaaS dashboard. It should feel warm, readable, calm and human. The approved hand-drawn bookshelf emblem and logo are the identity source of truth. The visual system keeps the essay as the primary content and removes competing ornament.

**Rule references:** Blake Crosley, *Design Principles* (typography, hierarchy, whitespace, 8 px rhythm, contrast); Elite Web Design Core (Restraint Over Excess, Whitespace Confidence, Typography as Structure, System Thinking, Accessible by Default); Aesthetic Web skill (separate brand presentation from task-product UI). Links and dates are recorded in `REBUILD_RESEARCH.md`.

## Typography — two families only

| Token | Font stack | Purpose |
|---|---|---|
| `--font-display` | `Georgia, serif` | Headlines only: hero, page, section, card and dashboard headings; the wordmark |
| `--font-body` | `system-ui, sans-serif` | All reading and interface copy: essays, excerpts, paragraphs, forms, navigation, metadata and utility text |

No third font is used. Georgia is reserved for display hierarchy; system UI is used for every paragraph and long-form essay so reading remains neutral, familiar and consistent. The bookshelf illustration—not novelty typography—carries TES’s handmade character.

**Justification:** Elite Typography / Font Pairing says serif headlines with sans-serif body; the user brief requires exactly one display and one reading family. Blake’s Typography as Structure and type-scale guidance support the scale and hierarchy. A system body stack avoids external font requests and font-induced layout shift. The audit explicitly verifies `.essay-body`, excerpts, author metadata and paragraph roles use `--font-body`.

### Modular type scale

Base: 1 rem (16 px). Ratio: 1.25 (Major Third). Every authored `font-size` uses one of these eight tokens; no arbitrary values or one-off clamp sizes.

| Token | rem | Approx px | Intended use |
|---|---:|---:|---|
| `--type-0` | 0.8 | 12.8 | Captions and compact metadata |
| `--type-1` | 1 | 16 | Default body and form text |
| `--type-2` | 1.25 | 20 | Lead and essay body |
| `--type-3` | 1.5625 | 25 | Card and sub-section headings |
| `--type-4` | 1.953125 | 31.25 | Secondary emphasis |
| `--type-5` | 2.44140625 | 39.06 | Section and admin headings |
| `--type-6` | 3.0517578125 | 48.83 | Page headings |
| `--type-7` | 3.814697265625 | 61.04 | Homepage hero |

**Justification:** Blake’s Type Scale / 1.25 Major Third and Elite Typography / Type Scale. `scripts/audit-design.mjs` checks every adjacent ratio and rejects literal `font-size` values outside the eight tokens.

### Leading and reading measure

- `--leading-tight: 1.16` for display headlines.
- `--leading-normal: 1.5` for UI/body copy.
- `--leading-reading: 1.7` for long-form essays.
- Body baseline: `--type-1 × 1.5 = 24 px`.
- Reading column: `--content-reading: 48rem`, designed to keep long-form text near the 45–75 character measure recommended by Elite Typography; final line length depends on the actual font metrics and viewport.

**Justification:** Blake and Elite Typography recommend 1.5–1.7 body leading and a 45–75 character measure. Editorial copy gets the wider leading; controls remain compact but not compressed.

## Spacing — one 8 px unit

`--space-unit` is derived from body line-height: `--body-line / 3`. At a 16 px body size and 1.5 leading, this equals 8 px. Every margin, padding and gap uses the unit or its multiplier; `0` and `auto` are layout resets, not exceptions to the rhythm.

| Token | Multiple | Nominal value |
|---|---:|---:|
| `--space-1` | 1 | 8 px |
| `--space-2` | 2 | 16 px |
| `--space-3` | 3 | 24 px |
| `--space-4` | 4 | 32 px |
| `--space-6` | 6 | 48 px |
| `--space-8` | 8 | 64 px |
| `--space-10` | 10 | 80 px |
| `--space-12` | 12 | 96 px |
| `--space-16` | 16 | 128 px |

**Justification:** Blake’s Spacing/Rhythm and Elite Spacing Systems / 8 px Grid and Proximity. Related elements are grouped closer; unrelated sections receive more whitespace. `scripts/audit-design.mjs` rejects raw CSS dimensions in `margin`, `padding`, `gap`, `row-gap` and `column-gap`.

## Color system

| Token | Value | Purpose |
|---|---|---|
| `--paper` | `#f7f4ec` / `oklch(96% 0.012 84)` | Main background |
| `--surface` | `#eeece5` / `oklch(93% 0.012 84)` | Secondary surface |
| `--surface-raised` | `#fffdf7` / `oklch(98% 0.008 84)` | Form and panel surface |
| `--ink` | `#282a27` / `oklch(25% 0.008 90)` | Primary text |
| `--muted` | `#62645e` / `oklch(47% 0.009 90)` | Secondary text |
| `--line` | `#dcd9d0` / `oklch(88% 0.01 84)` | Borders |
| `--accent` | `#536d83` / `oklch(48% 0.045 245)` | Links, focus and primary action |
| `--accent-deep` | `#344d63` / `oklch(36% 0.045 245)` | Dark blue section surface |

There is no rust accent or competing decorative palette. Status feedback may use semantic success/error styling when a workflow needs it, but it does not expand the brand palette. No gradients, grain overlays, extra illustration marks or shadow stack are used.

**Justification:** Blake's 60–30–10 visual hierarchy and WCAG AA contrast rule; Elite Color Theory's primitive-to-semantic tokens and avoid-color-only-communication rule. The palette is neutral-dominant with muted blue reserved for actions and navigation.

## Layout and hierarchy

- Wide content maximum: `76rem`.
- Essay reading maximum: `48rem`.
- Public hero has one dominant action (“Explore the essays”); contribution is secondary.
- Library rows prioritize title and essay context over card chrome.
- Administration uses muted surfaces, clear tabular hierarchy and restrained borders because it is a task interface, not the public brand hero.
- No stock student photographs, decorative gradients, glow, heavy shadow stacks or gratuitous cards.

**Justification:** Blake's single-clear-CTA / F-pattern content hierarchy and Elite Visual Hierarchy's scale, proximity and one-primary-action rules. GoodUI is treated as a catalogue of experiment ideas—not a universal pattern library. TES has not run A/B tests, so no conversion claim is made.

## Content restraint and visual hierarchy

- The approved bookshelf logo is the primary brand illustration; there is no generic icon set or stock student imagery.
- Decorative quote marks, the redundant hero caption and the placeholder “TES” band ornament were removed. The copy and negative space carry the composition.
- Homepage and section screens have one dominant action; secondary links are visually subordinate.
- No filler statistics, testimonials, unreadable labels or placeholder metrics are presented. Empty states explain the actual current state.
- The style audit checks that every CSS class selector is referenced in the source and every reusable Astro component is used. Natural-language copy still receives a human editorial pass.

**Justification:** Shokunin Aesthetic Web / Restraint and Purposeful Design; Elite Visual Hierarchy / One Primary Action, Proximity and Whitespace; Blake / hierarchy and single clear CTA. GoodUI is used as a catalogue of experimentally evaluated patterns, not as proof that TES’s choices will convert. TES has not run an A/B test.

## Motion system

| Token | Value | Use |
|---|---:|---|
| `--duration-fast` | 140 ms | Focus, button press, compact hover state |
| `--duration-medium` | 220 ms | Menu and state transitions |
| `--duration-page` | 320 ms | Native page view transition |

Use the `--ease-standard` and `--ease-press` curves already defined in CSS. Motion is limited to short entrance reveals, focus/hover/press feedback, mobile navigation and browser-native view transitions. No perpetual animation or scroll-triggered parallax.

`prefers-reduced-motion: reduce` disables scroll behavior, animation and transition movement. View transitions use the browser-native API and keep normal full-page navigation as the base experience. Astro’s View Transitions guide documents automatic reduced-motion handling when client routing is enabled; TES retains normal navigation and also defines its own reduced-motion CSS fallback.

**Justification:** Elite Core's Intentional Motion rule (“motion explains state, not decoration”), Elite hierarchy's motion-as-attention rule, and Astro's documented automatic reduced-motion support for view transitions.

## Image pipeline

- Approved logo and emblem are stored in `src/assets/brand/` as WebP.
- All Astro-rendered images use `Image` from `astro:assets` with explicit `width`, `height` and `alt`.
- There are no image files in `public/` and no raw `<img>` tags in Astro pages.
- The homepage logo is eager/high-priority because it is the hero/LCP candidate; the navigation emblem is dimensioned and small.

**Justification:** Astro Images documentation (local image transformation, responsive output, explicit dimensions to reduce CLS) and DeployHQ's Astro performance checklist (keep image sources in `src/assets`, avoid unoptimized public image bypasses).

## Quality gates

`npm run audit:design` verifies:

- Eight exact type tokens in a 1.25 progression.
- Exactly two font-family tokens and token-only font-size declarations.
- Body line-height and 8 px base derivation.
- Tokenized margin, padding and gap values.
- Reduced-motion and view-transition declarations.
- No raw images or inline style attributes in source.
- Explicit width/height/alt on each Astro `Image`.
- No public image files or unreferenced local brand assets.
- No unreferenced Astro components.

The audit is a source-level check, not a browser-based WCAG certification or performance measurement.
