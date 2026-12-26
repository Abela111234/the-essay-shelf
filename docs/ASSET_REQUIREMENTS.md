# TES visual assets

## Approved brand assets

Keep brand artwork in `src/assets/brand/` and use the shared `BrandMark` component in the header, footer and intro.

| Asset | Current use |
|---|---|
| `tes-bookshelf-emblem.webp` | Header, footer and intro mark |
| `the-essay-shelf-logo.webp` | Open Graph / social identity |

## Photography currently referenced by the site

All photography imports belong in `src/assets/photography/` and must be rendered through Astro's `Picture` / `Image` pipeline with explicit dimensions and accurate alt text.

| Asset | Current use |
|---|---|
| `gavin-wilson-zgfNV3ROdIg-unsplash.jpg` | Homepage hero |
| `chris-panas-_iXHNr0Y3A4-unsplash.jpg` | Homepage contribution invitation |
| `ire-photocreative-CDQ9CKvYreg-unsplash.jpg` | About page background |
| `taylor-D9_QOTmbFAg-unsplash.jpg` (repository root) | Essays catalogue hero |

The remaining files in `src/assets/photography/` are not additional pages by default; check their actual references before adding or removing them.

## Visual direction and asset approval

The existing licensed Unsplash photos are temporary assets, not a substitute for TES-owned photography. Do not add generic desk, book, laptop or study stock imagery, and do not fabricate AI photographs or a new brand identity.

The rebuild needs original or specifically approved imagery that communicates the essay-sharing mission—for example, genuine student writing or an intentionally composed editorial image of essays as lived experience. Ask the site owner to provide or approve any replacement photograph and any new social-share artwork before integration. Keep source, permission and attribution records with the project documentation.

Meaningful content images need concise descriptive alt text. Images that are purely atmospheric backgrounds should use empty alt text. Never use a background image to convey information that is absent from text.
