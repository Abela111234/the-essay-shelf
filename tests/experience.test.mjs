import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('header logo, Home navigation item and footer brand use a fresh document navigation', async () => {
  const layout = await read('../src/layouts/SiteLayout.astro');

  assert.match(layout, /class="brand" data-header-logo data-astro-reload href="\/" /);
  assert.match(layout, /data-astro-reload=\{item\.key === 'home' \? '' : undefined\}/);
  assert.match(layout, /class="footer-brand" data-astro-reload href="\/">/);
  assert.doesNotMatch(layout, /meta name="tes-page"/);
});

test('homepage two-column hero starts only after its stacked-layout breakpoint', async () => {
  const layout = await read('../public/css/layout-system.css');

  assert.match(layout, /@media \(min-width: 54\.0625rem\)\s*\{\s*body\[data-page="home"\] \.reading-room-hero-content/);
  assert.doesNotMatch(layout, /@media \(min-width: 640px\)\s*\{\s*body\[data-page="home"\] \.reading-room-hero-content/);
});

test('essays page uses the new ladder photograph through Astro responsive image processing', async () => {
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
