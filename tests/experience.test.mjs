import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Home, header and footer navigation use Astro client-side transitions', async () => {
  const layout = await read('../src/layouts/SiteLayout.astro');
  assert.match(layout, /<ClientRouter\s*\/>/);
  assert.match(layout, /transition:persist="tes-site-header"/);
  assert.doesNotMatch(layout, /data-astro-reload/);
  const experience = await read('../public/js/experience.js');
  assert.match(experience, /document\.addEventListener\('astro:page-load', initPage\)/);
  assert.match(experience, /document\.addEventListener\('astro:before-swap'/);
});

test('cinematic intro holds for four seconds and exits along a horizontal split', async () => {
  const script = await read('../public/js/experience.js');
  const css = await read('../public/css/premium-experience.css');
  assert.match(script, /setTimeout\(resolve, 4_100\)/);
  const panelMotion = script.slice(script.indexOf('const panelAnimations'), script.indexOf('activeIntroAnimations = [...panelAnimations]'));
  assert.match(panelMotion, /translateY\(-100vh\)/);
  assert.match(panelMotion, /translateY\(100vh\)/);
  assert.doesNotMatch(panelMotion, /translate3d|translateX/);
  const panelStyles = css.slice(css.indexOf('.tes-intro-panel-a'), css.indexOf('.tes-intro-logo {'));
  assert.match(panelStyles, /height: 50%/);
  assert.doesNotMatch(panelStyles, /clip-path/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('homepage two-column hero starts only after its stacked-layout breakpoint', async () => {
  const layout = await read('../public/css/layout-system.css');
  assert.match(layout, /@media \(min-width: 54\.0625rem\)\s*\{\s*body\[data-page="home"\] \.reading-room-hero-content/);
  assert.doesNotMatch(layout, /@media \(min-width: 640px\)\s*\{\s*body\[data-page="home"\] \.reading-room-hero-content/);
});

test('essays page uses the approved ladder photograph through Astro responsive image processing', async () => {
  const page = await read('../src/pages/essays/index.astro');
  const theme = await read('../public/css/poetcore.css');
  const premium = await read('../public/css/premium-experience.css');
  assert.match(page, /import \{ Picture \} from 'astro:assets'/);
  assert.match(page, /import collectionHeroImage from '\.\.\/\.\.\/\.\.\/taylor-D9_QOTmbFAg-unsplash\.jpg'/);
  assert.match(page, /src=\{collectionHeroImage\}/);
  assert.match(page, /widths=\{\[800, 1280, 1920\]\}/);
  assert.match(theme, /\.library-hero-media \.library-hero-photo img/);
  assert.doesNotMatch(premium, /The essay catalogue heading is intentionally flat/);
});


test('matching result template includes every node required by the client renderer', async () => {
  const page = await read('../src/pages/match.astro');
  const script = await read('../public/js/site.js');
  assert.match(page, /<p class="matching-result-themes" data-match-themes hidden><\/p>/);
  assert.match(script, /const themes = article\.querySelector\('\[data-match-themes\]'\)/);
  assert.match(script, /if \(!category \|\| !link \|\| !excerpt \|\| !credit \|\| !themes\) return/);
});


test('essay sorting uses the shared searchable-select and submits the filter form', async () => {
  const page = await read('../src/pages/essays/index.astro');
  const component = await read('../src/components/SearchableSelect.astro');
  const script = await read('../public/js/site.js');
  assert.match(page, /<SearchableSelect[\s\S]*?id="sort"[\s\S]*?form="essay-filter-form"[\s\S]*?autoSubmit/);
  assert.doesNotMatch(page, /<select\s+id="sort"/);
  assert.match(component, /data-auto-submit=\{autoSubmit \? 'true' : undefined\}/);
  assert.match(component, /data-combobox-value form=\{form\}/);
  assert.match(script, /input\.addEventListener\('change',[\s\S]*targetForm\.requestSubmit\(\)/);
});


test('matching input is not cached client-side and is cleared after a successful search', async () => {
  const page = await read('../src/pages/match.astro');
  const script = await read('../public/js/site.js');
  const matchingBlock = script.slice(script.indexOf("const matchingForm"), script.indexOf("document.querySelectorAll('form [maxlength]')"));
  assert.match(page, /name="description"[\s\S]*?autocomplete="off"/);
  assert.doesNotMatch(matchingBlock, /localStorage|sessionStorage|indexedDB/);
  assert.match(matchingBlock, /matchingForm\.reset\(\)/);
});
