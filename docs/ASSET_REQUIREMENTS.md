# TES visual assets

Keep publishable photography in `src/assets/photography/` and import it through Astro's asset pipeline. Do not move these files to `public/` or reference them by guessed runtime URLs.

| Asset | Use |
|---|---|
| `tes-bookshelf-emblem.webp` in `src/assets/brand/` | Header and footer mark |
| `the-essay-shelf-logo.webp` in `src/assets/brand/` | Logo source and Open Graph identity |
| `gavin-wilson-zgfNV3ROdIg-unsplash.jpg` | Homepage hero background |
| `chris-panas-_iXHNr0Y3A4-unsplash.jpg` | Homepage contribution CTA background |
| `infralist-com-UOiNcIb6IWQ-unsplash.jpg` | Essays index hero background |
| `ire-photocreative-CDQ9CKvYreg-unsplash.jpg` | About-page background |
| `isaac-benhesed-RqtElNpHcs8-unsplash.jpg` | Additional photography asset |
| `maxime-galliot-BIqZgKZmu7w-unsplash.jpg` | Additional photography asset |

Use Astro's `Picture` component with 800px and 1920px responsive widths, AVIF and WebP source sets, and the original JPEG as the fallback. The old `tes-home-hero-paper.jpg`, `tes-home-reading-desk.jpg`, `tes-about-window-study.jpg`, and `tes-essays-index-paper.jpg` source assets have been retired and removed.

Only publish photos TES owns or has permission to use. Keep source and permission records with the project documentation. Give each meaningful image concise, accurate alt text; decorative images should use empty alt text.
