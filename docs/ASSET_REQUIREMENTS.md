# TES asset requirements

| Asset | Location | Current use |
|---|---|---|
| Original bookshelf emblem | `src/assets/brand/tes-bookshelf-emblem.webp` | Favicon, navigation, footer |
| Original Essay Shelf wordmark | `src/assets/brand/the-essay-shelf-logo.webp` | Homepage hero and Open Graph image |
| Hero photography | `src/assets/photography/tes-hero-library.jpg` | Homepage background |
| Reading photography | `src/assets/photography/tes-reading-detail.jpg` | Homepage contribution section |

The original bookshelf illustration and wordmark remain unchanged. The visual identity uses a premium jewel palette around them: midnight, oxblood, emerald, sapphire and antique brass. Do not substitute a flower or unrelated generic icon.

Keep image files inside `src/assets` and import them through `astro:assets`. Do not place image files in `public/`; this keeps them in the build's image optimization pipeline.

Use images that TES owns or has permission to publish. Retain source and permission information for each photograph.
