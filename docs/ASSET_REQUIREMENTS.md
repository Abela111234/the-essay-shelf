# TES asset requirements

| Asset | Location | Current use | Status |
|---|---|---|---|
| Colorful TES mark | `src/assets/brand/tes-color-mark.svg` | Favicon, header identity, footer and homepage | Local SVG, imported through `astro:assets` |
| Hero photography | `src/assets/photography/tes-hero-library.jpg` | Homepage background | Locally stored and optimized by Astro |
| Reading photography | `src/assets/photography/tes-reading-detail.jpg` | Homepage contribution section | Locally stored and optimized by Astro |
| Previous brand marks | `src/assets/brand/tes-bookshelf-emblem.webp`, `the-essay-shelf-logo.webp` | Compatibility for older asset routes | Retained during the brand transition |

## Image guidance

The homepage uses the supplied images. Keep image files inside `src/assets` and import them through `astro:assets`; do not place image files in `public/`. This keeps image handling inside the build pipeline.

Use images that TES owns or has permission to publish. Retain the original source and permission information for each asset.
