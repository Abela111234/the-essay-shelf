# TES design system

## Brand direction

The approved hand-drawn bookshelf emblem and original Essay Shelf wordmark are the identity source of truth. Keep their original silhouette and illustration. Color is applied through restrained jewel-toned details and the surrounding interface, never by replacing the bookshelf with a flower, abstract AI mark or unrelated symbol.

The public experience is a warm, premium editorial library. It should feel carefully made, calm and welcoming. The essay remains the main content.

## Signature palette

| Role | Color | Use |
|---|---|---|
| Midnight | `#18263D` | Main actions, navigation CTA, deep surfaces |
| Oxblood | `#71364C` | Personal and reflective essay accents |
| Emerald | `#397364` | Community and activity accents |
| Sapphire | `#345D7C` | Academic and information accents |
| Antique brass | `#B49A67` | Fine borders, small highlights and focus rings |
| Warm neutral | `#F5F3EF` | Main page background |
| White glass | `rgba(255,255,255,.74)` | Cards, forms and navigation surfaces |

Color belongs to a system. Each category can have a recognizable accent, while the same neutral surfaces, type, controls and spacing keep the site coherent. Avoid default orange-purple gradients, rainbow fills and using every accent on the same component.

## Composition

Use a 1.618 / 1 proportion as a composition guide, not a rigid rule. The homepage gives one action clear priority. The hero CTA is larger than secondary links and uses the midnight surface with a fine brass edge. Repeated calls to browse the same collection should be removed when the navigation and primary CTA already provide that route.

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
