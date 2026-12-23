# The Essay Shelf — image brief

## Current approved file locations

Store original photography in `src/assets/photography/` and import it through `astro:assets`.

| Filename | Intended placement | Visual role |
|---|---|---|
| `gavin-wilson-zgfNV3ROdIg-unsplash.jpg` | Homepage hero | Full-width library interior; room for dark overlay and readable copy |
| `chris-panas-_iXHNr0Y3A4-unsplash.jpg` | Homepage contribution CTA | Hand writing at a desk; restrained contribution invitation |
| `infralist-com-UOiNcIb6IWQ-unsplash.jpg` | Essays index introduction | Notebook and writing detail |
| `ire-photocreative-CDQ9CKvYreg-unsplash.jpg` | About page | Handwritten manuscript detail |
| `isaac-benhesed-RqtElNpHcs8-unsplash.jpg` | Photography library | Additional approved manuscript photography |
| `maxime-galliot-BIqZgKZmu7w-unsplash.jpg` | Photography library | Additional approved study photography |

## Image handling

- Import images from `src/assets/photography/` using `astro:assets`; do not reference these files as hard-coded public URLs.
- Use Astro's `Picture` component with AVIF and WebP sources and the imported original as the JPEG fallback.
- Request at least two responsive widths: 800px for mobile/tablet and 1920px for desktop.
- Preserve source originals. Let the build pipeline generate responsive, modern-format variants; do not commit generated output to the source asset directory.
- Write descriptive alt text for meaningful images. Use empty alt text only for images that are genuinely decorative.
- Keep books, handwriting and other focal objects visible when the image is cropped on narrow screens.
- Avoid text embedded in the photograph, watermarks, brand marks, or identifiable private information.

## Image rights

Use images TES owns, has permission to publish, or that carry a licence permitting this use. Pinterest and other inspiration sources are not permission to reproduce a photograph. Record the source and licence or permission details before publication.
