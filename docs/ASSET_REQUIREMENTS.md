# The Essay Shelf — asset requirements

**Date:** 21 December 2026

## Assets in use now

| Asset | Location | Current use | Status |
|---|---|---|---|
| Bookshelf emblem | `src/assets/brand/tes-bookshelf-emblem.webp` | Favicon and header identity | Existing local asset; retained |
| Wordmark / bookshelf illustration | `src/assets/brand/the-essay-shelf-logo.webp` | Homepage hero image, Open Graph identity | Existing local asset; retained |
| Essay cover treatment | CSS in `public/css/redesign.css` | Category label and typographic quote-cover across essay previews | Generated from design tokens; no external file or schema field |

The current release does not require extra photography to operate. The typographic covers are intentional, not placeholders that fetch remote images.

## Optional future assets

These are suggestions for a later art/asset pass, not a blocker to this implementation. The user can provide original photos or visual references; publication rights and subject consent must be checked before use.

| Placement | Purpose | Suggested dimensions / ratio | Subject and composition | Lighting / color | Desktop / mobile |
|---|---|---|---|---|---|
| Homepage hero editorial photograph (optional) | Add human warmth only if a genuine, rights-cleared image makes the mission clearer than the existing identity art | 1800 × 2200 px; 4:5 portrait crop | A real, consented study/reading environment or still life; no staged “admissions success” imagery; no identifiable student unless permission is explicit | Natural window light, tactile paper/books, warm neutral palette, restrained contrast | Separate 4:5 and 3:4 crops if subject framing differs |
| Homepage section detail (optional) | A quiet image supporting the contribution / reading philosophy section | 1600 × 1100 px; 16:11 landscape | Hands annotating a paper, marked-up notebook, or actual desk texture; no legible private data | Soft warm light; true-to-life color | 16:11 desktop; 4:5 mobile crop |
| Editorial brand texture (optional) | Introduce a light decorative paper/fiber texture only if it remains subtle and does not reduce text contrast | 2000 × 2000 px; square seamless tile | Original photographed paper or hand-made texture | Very low contrast, warm ivory, no visible words/logos | Same asset across breakpoints |
| Future category illustrations (optional) | Help distinguish a large collection if category count and usage justify it | 1000 × 1200 px; 5:6 portrait per approved category | Abstract, author-neutral still-life or original illustration, never a claimed depiction of the essay's actual life event | Palette limited to existing tokens | Portrait desktop and a square crop where necessary |

## Per-essay cover imagery — not currently supported

The current D1 published-essay schema has no dedicated cover-image field or asset association. Do not place arbitrary images in `EssayRow.astro` and imply that they belong to an author's experience. If editorially approved in future, design and test the complete association workflow before adding a migration:

1. Choose a durable private/public asset storage approach and define access boundaries.
2. Define the contributor permission language and proof of image rights.
3. Add editorial upload/review/replace/remove controls with author-specific authorization.
4. Add malware/type/size validation and quarantine as appropriate.
5. Store a stable asset identifier and safe derivative metadata, not a temporary external URL.
6. Require alt text or a considered decorative-image decision.
7. Add responsive renditions, intrinsic dimensions, format negotiation and deletion lifecycle.
8. Migrate with nullable values and verify that every existing essay still renders correctly.

Do not enable document or image uploads in production unless the entire scanning, quarantine, retention and removal lifecycle is deployed and verified.

## Delivery and optimization rules

- Commit local assets or use a controlled, permissioned image service; never commit temporary Pinterest or social-media URLs.
- Provide explicit width and height to prevent layout shift.
- Generate AVIF/WebP or other modern formats through the selected image pipeline, with fallback as needed.
- Use responsive `srcset`/sizes when there are multiple real sizes.
- Prioritize the homepage hero only; lazy-load below-the-fold editorial images.
- Write concise, specific alt text; use empty alt text for purely decorative art.
- Check composition at phone width before approving a crop.
- Maintain license/permission provenance alongside the asset in the editorial workflow.
