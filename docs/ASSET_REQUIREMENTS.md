# TES visual assets

| Asset | Location | Use |
|---|---|---|
| Original bookshelf emblem | `src/assets/brand/tes-bookshelf-emblem.webp` | Header, footer and original mark source |
| Original full logo | `src/assets/brand/the-essay-shelf-logo.webp` | Homepage logo source and Open Graph identity |
| Hero photography | `src/assets/photography/tes-hero-library.jpg` | Homepage background |
| Reading photography | `src/assets/photography/tes-reading-detail.jpg` | Homepage contribution section |

`src/components/BrandMark.astro` preserves the source logo artwork and recolors its original shapes with a restrained midnight, mineral teal, muted plum and antique brass palette. The logo artwork itself is retained.

Keep image assets in `src/assets` and import them through Astro's asset pipeline. Do not place image files in `public/`. Use photos TES owns or has permission to publish, and keep source and permission records.
