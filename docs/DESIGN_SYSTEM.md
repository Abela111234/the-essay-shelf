# TES design system

## Brand direction

The approved hand-drawn bookshelf emblem and original Essay Shelf wordmark are the identity source of truth. Keep their original silhouette and illustration. Color is applied through restrained jewel-toned details and the surrounding interface, never by replacing the bookshelf with a flower, abstract AI mark or unrelated symbol.

The public experience is a warm, premium editorial library. It should feel carefully made, calm and welcoming. The essay remains the main content.

## Signature palette — Poetcore refinement (25 December 2026)

The warm paper/ink palette is the current public-site direction. Earlier midnight/sapphire/emerald palette references are superseded for public pages.

| Role | Color | Use |
|---|---|---|
| Warm paper | `#F7F2E9` | Main public page background |
| Warm surface | `#EFE7DB` | Secondary surfaces |
| Raised paper | `#FFFCF6` | Cards and form fields |
| Warm ink | `#352D29` | Main text and dark surfaces |
| Terracotta | `#A34F36` | Primary CTA, focus and personal-statement accent |
| Deep terracotta | `#7E3927` | Hover/pressed primary states |
| Marigold | `#D9A441` | Small highlight, border and academic accent |
| Rose | `#96586B` | Community and identity accent |
| Moss | `#5B713F` | Challenge and growth accent |
| Teal | `#386E67` | Extracurricular accent |
| Plum | `#775B82` | Other supplement accent |

Topic accents are assigned by actual category and used sparingly. The base remains warm neutral; the accent palette is not a rainbow repaint. Maintain readable contrast and visible keyboard focus.

## Composition

Use a 1.618 / 1 proportion as a composition guide, not a rigid rule. The homepage gives one action clear priority. The hero CTA uses terracotta/marigold against warm ink; secondary actions stay quieter. Repeated calls to browse the same collection should be removed when the navigation and primary CTA already provide that route.

The homepage collection uses a restrained featured-card ratio. The image-led contribution section follows a 61.8 / 38.2 image-to-copy split on wide screens and becomes one column on mobile.

## Typography and reading

Keep the two existing locally available font stacks:
- Display: editorial serif for headlines.
- Body: system sans-serif for navigation, forms, metadata and essay text.

Long-form essay pages prioritize a readable measure, generous line-height and clear metadata. Interface labels stay concise and functional.

## Forms and data entry

- Short, familiar choices remain native selects.
- Long lists use searchable autocomplete fields.
- Country options are generated from the ISO region-code catalogue through `Intl.DisplayNames`.
- The university catalogue is a broad starter list of internationally recognised institutions, with free-text entry always available.
- Selecting “Other” reveals a required text field. A contributor can enter an institution or country that is not listed.
- Never force an author to select a famous university or a country to submit an essay.

## Navigation and interaction

The glass header hides on downward scroll and returns on upward scroll. Keep active-page indication, visible keyboard focus, touch-friendly targets and reduced-motion support. Dropdowns and controls must remain usable by keyboard and touch; hover is supplemental, never the only interaction.

## Trust and transparency

State clearly what happens after a form is submitted. Contact messages are encrypted and stored in the D1 database; authorized staff read them in Admin → Contact messages. No contact notification or automatic reply is sent at present. Do not imply that a message has been emailed or that a response is guaranteed.

The sample essay at `/preview/sample-essay` is fictional and noindexed. It is a layout QA fixture, not a public collection entry or a real applicant story.

## Research references

- [WAI-ARIA Authoring Practices: Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)
- [MDN: ARIA combobox role](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/combobox_role)
- [Tallinn Design System: searchable select behavior](https://disain.tallinn.ee/docs/components/forms/select/)
- [Smashing Magazine: partially persistent navigation](https://shop.smashingmagazine.com/2023/05/sticky-menus-ux-guidelines/)
- [Adobe: visual identity and color roles](https://www.adobe.com/uk/creativecloud/design/discover/visual-identity)

These are design references, not claims that the site has passed an independent accessibility or conversion audit.
