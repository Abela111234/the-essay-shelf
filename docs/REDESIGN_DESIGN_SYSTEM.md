# The Essay Shelf — redesign design system

**Version:** Editorial redesign v1  
**Date:** 21 December 2026

The design system documents the values in `public/css/redesign.css`. It is intentionally small: a publication needs typographic hierarchy, consistent spacing, trustworthy color and clear controls—not a large component taxonomy.

## Visual idea

**A reading room with a living shelf.** Warm materials, precise editorial alignment, clear labels, restrained accent colors and a page rhythm that alternates between quiet reading space and confident editorial moments.

The visual language is not intended to imitate an existing publication, brand, app or social platform.

## Color tokens

| Token | Value | Role |
|---|---|---|
| `--paper` | `#f4efe5` | Main page background |
| `--surface` | `#e9e1d3` | Secondary bands and quiet surfaces |
| `--surface-raised` | `#fbf8f1` | Cards and form surfaces |
| `--ink` | `#2b241f` | Primary text |
| `--muted` | `#6b6259` | Supporting text |
| `--line` | `#d8cdbf` | Rules, outlines and separators |
| `--accent` | `#a84f38` | Links, focus and primary action |
| `--accent-deep` | `#59392f` | Dark editorial band / active accent |
| `--olive` | `#65715a` | Secondary accent and contribution band |
| `--gold` | `#aa854c` | Small highlight and decorative rule |
| `--paper-on-accent` | `#fff9f0` | Text on dark/colored surfaces |

Use accent colors to establish hierarchy, not as a rainbow. Never put muted text on an accent surface without checking the actual contrast ratio. A formal contrast verification is still required before launch.

## Typography

### Roles

- **Display:** `Iowan Old Style`, `Baskerville`, `Palatino Linotype`, `Book Antiqua`, `Georgia`, serif.
- **Body and controls:** `Avenir Next`, `Segoe UI`, `Helvetica Neue`, `system-ui`, sans-serif.

The design uses system-available fonts to avoid third-party font requests, extra licensing dependencies and network delays. Rendering will vary by operating system, so a visual pass on Windows, Android and at least one Apple platform is desirable. No downloadable font files are currently bundled.

### Scale

A 1.25 Major Third progression from a 16 px / 1 rem base:

| Token | Size |
|---|---:|
| `--type-0` | 0.8 rem |
| `--type-1` | 1 rem |
| `--type-2` | 1.25 rem |
| `--type-3` | 1.5625 rem |
| `--type-4` | 1.953125 rem |
| `--type-5` | 2.44140625 rem |
| `--type-6` | 3.0517578125 rem |
| `--type-7` | 3.814697265625 rem |

Use the upper end only for page-opening or section display. Body copy should remain comfortably readable and should not inherit display line-height or tracking.

### Line height and measure

- `--leading-tight`: 1.16.
- `--leading-normal`: 1.5.
- `--leading-reading`: 1.7.
- `--content-wide`: 76 rem.
- `--content-reading`: 48 rem.

The essay body gets the longer reading line-height and a constrained text measure. Metadata and labels stay compact but should not be the visual focus.

## Spacing and grid

`--body-line` is derived from the 1 rem base and `--leading-normal`; `--space-unit` is one third of that body line, yielding an approximately 8 px base rhythm. The public styles use tokenized multiples (`--space-1`, `--space-2`, `--space-3`, `--space-4`, `--space-6`, `--space-8`, `--space-10`, `--space-12`, `--space-16`). Avoid arbitrary one-off values unless they are intrinsic to a control or visual marker.

- Main page content is centered in the `--content-wide` measure with consistent side gutters.
- Reading copy uses `--content-reading` and generous vertical spacing.
- Explore uses three columns on wide screens, two on tablets/narrow desktop, and one at very narrow widths; CSS columns preserve the source DOM sequence.
- Homepage featured essays use a distinct CSS grid, not the same masonry rule.
- Metadata is allowed to wrap; fixed-width text should not cause horizontal overflow.

## Breakpoints

Current composition breakpoints are:

- `68rem`: reduce the primary three-column discovery/grid treatment to two columns and rebalance the principle band.
- `48rem`: switch the navigation to a disclosure menu; stack primary hero and major page compositions; simplify browse filters and reading page.
- `22rem`: reduce the library to one column and collapse multi-column filter/form details.

These are composition decisions, not claims that the site has been tested at every intermediate width. Browser QA remains required at 360 × 800, 390 × 844, 768 × 1024, 1440 × 900 and 1920 × 1080 as well as narrow edge cases.

## Image and cover rules

- The homepage brand artwork is an existing local WebP imported with `astro:assets` and explicit dimensions.
- Essay covers are typographic and CSS-based; they do not pretend to depict an essay's subject or author.
- No external image URL, Pinterest URL or unverified stock image is permitted in committed content.
- If an approved image is introduced later, store it in a durable, controlled asset system, supply alt text, intrinsic dimensions and responsive renditions, and lazy-load it below the fold.

## Border, radius and elevation

- Primary cards and controls use square or near-square corners; no default pill/card treatment.
- Rules use `--line`; borders are structural rather than decorative frames around every block.
- Elevation is rare and primarily used on hover or the mobile navigation surface.
- Avoid layering shadows and outlines around every component.

## Motion and interaction

| Token | Value | Use |
|---|---|---|
| `--ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | Editorial entrances and gentle transitions |
| `--ease-press` | `cubic-bezier(0.23, 1, 0.32, 1)` | Small control feedback |
| `--duration-fast` | `140ms` | Focus/press feedback |
| `--duration-medium` | `220ms` | Hover and card transitions |
| `--duration-page` | `320ms` | Native cross-document view transition |
| `--z-header` | `20` | Sticky header |

Motion must not be essential to meaning. The stylesheet includes a reduced-motion override. Native page navigation remains intact; `@view-transition { navigation: auto; }` is progressive enhancement rather than an SPA router.

## Interaction conventions

- Links navigate; buttons perform actions.
- Every form control has a visible label or a programmatic name that accurately describes it.
- Active navigation uses `aria-current="page"`.
- Save buttons expose state through `aria-pressed`.
- Asynchronous share feedback uses a polite live region.
- The reading-progress indicator is a native `progress` element, not a visually simulated status alone.
- Mobile navigation uses native `details`/`summary` and can be opened and closed with the keyboard.
- Saved content is stored locally in the reader's browser; no user account or server sync is implied.

## Component conventions

- `SiteLayout.astro`: shared document metadata, navigation, skip link, footer and optional interaction scripts.
- `EssayRow.astro`: editorial essay preview with typographic cover and true essay metadata.
- Public pages compose sections directly; avoid adding a generic component layer unless the pattern is genuinely repeated.
- Admin remains on its existing separate visual / authorization path and must not inherit the public editorial palette without a separate review.

## Accessibility and performance target

The intended accessibility target is WCAG 2.2 AA, subject to manual verification. Use `prefers-reduced-motion`, visible focus, semantic landmarks, labels and clear text contrast. Target Core Web Vitals remain LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1 at p75; no actual score is claimed until a browser/Lighthouse run is recorded.
