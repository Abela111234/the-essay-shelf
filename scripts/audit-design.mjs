import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';

const root = process.cwd();
const baseCss = await readFile(join(root, 'public/css/site.css'), 'utf8');
const redesignCss = await readFile(join(root, 'public/css/redesign.css'), 'utf8');
const css = `${baseCss}\n${redesignCss}`;
const introCss = await readFile(join(root, 'public/css/premium-experience.css'), 'utf8');
const introJs = await readFile(join(root, 'public/js/experience.js'), 'utf8');
const layoutSource = await readFile(join(root, 'src/layouts/SiteLayout.astro'), 'utf8');
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

// Elite Design Core / Typography: 1.25 Major Third from a 16px base.
const expected = [0.8, 1, 1.25, 1.5625, 1.953125, 2.44140625, 3.0517578125, 3.814697265625];
const tokenBlock = redesignCss.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? '';
const actual = [];
for (let index = 0; index < expected.length; index += 1) {
  const name = `--type-${index}`;
  const match = tokenBlock.match(new RegExp(`${name}:\\s*([0-9.]+)rem`));
  const value = match ? Number(match[1]) : NaN;
  actual.push(value);
  check(Number.isFinite(value) && value === expected[index], `${name} must be ${expected[index]}rem on the approved scale.`);
  if (index > 0 && Number.isFinite(value) && Number.isFinite(actual[index - 1])) {
    check(Math.abs(value / actual[index - 1] - 1.25) < 1e-9, `${name} must be exactly 1.25× the previous type token.`);
  }
}
check(tokenBlock.includes('--body-line: calc(var(--type-1) * var(--leading-normal))'), 'Body line-height must derive from base type and body leading.');
check(tokenBlock.includes('--leading-normal: 1.5'), 'Body line-height must use the 1.5 reading baseline.');
check(tokenBlock.includes('--space-unit: calc(var(--body-line) / 3)'), 'Base spacing unit must be one third of the body line-height (8px).');
check(tokenBlock.includes('--font-display: \"Iowan Old Style\", \"Baskerville\", \"Palatino Linotype\", \"Book Antiqua\", Georgia, serif') && tokenBlock.includes('--font-body: \"Avenir Next\", \"Segoe UI\", \"Helvetica Neue\", system-ui, sans-serif'), 'The design must use the approved locally available editorial and system fallback font stacks.');
for (const selector of ['.essay-excerpt', '.reading-author', '.essay-body', '.admin-essay-text']) {
  const rule = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]+)\\}`))?.[1] ?? '';
  check(rule.includes('font-family: var(--font-body)'), `${selector} is reading/supporting copy and must use the body font, not the display face.`);
}

// Font family declarations are limited to the two system tokens; native controls inherit.
for (const match of css.matchAll(/font-family\s*:\s*([^;]+);/g)) {
  const value = match[1].trim();
  check(['var(--font-display)', 'var(--font-body)'].includes(value), `Unapproved font family: ${value}`);
}
for (const match of css.matchAll(/font-size\s*:\s*([^;]+);/g)) {
  const value = match[1].trim();
  check(/^var\(--type-[0-7]\)$/.test(value), `Non-token font-size found: ${value}`);
}

// Blake Crosley + Elite Design Core spacing rule: every margin/padding/gap uses the
// 8px base-unit token family. Zero and auto are layout resets, not spacing values.
const spacingProperties = /(?:^|[;{\s])((?:margin|padding)(?:-(?:top|right|bottom|left|block|block-start|block-end|inline|inline-start|inline-end))?|gap|row-gap|column-gap)\s*:\s*([^;]+);/g;
for (const match of css.matchAll(spacingProperties)) {
  const property = match[1];
  const value = match[2].trim();
  const hasRawDimension = /(?:\d*\.)?\d+(?:px|rem|em|vh|vw|dvh|svh|lvh|%)\b/i.test(value);
  check(!hasRawDimension, `Spacing in ${property} uses a raw dimension: ${value}`);
  const isOnlyReset = value.split(/\s+/).every(part => part === '0' || part === 'auto');
  const isTokenized = /var\(--space-(?:unit|\d+)\)/.test(value) || /var\(--body-line\)/.test(value);
  check(isOnlyReset || isTokenized, `Spacing in ${property} must derive from --space-unit: ${value}`);
}

// Motion: short, purposeful transitions and a full reduced-motion alternative.
check(tokenBlock.includes('--duration-fast: 140ms') && tokenBlock.includes('--duration-medium: 220ms'), 'Motion durations must use the approved token system.');
check(css.includes('@media (prefers-reduced-motion: reduce)'), 'Reduced-motion media query is required.');
check(css.includes('@view-transition { navigation: auto; }'), 'Native view-transition declaration is expected for page continuity.');

// Homepage intro is a timed sequence, not an incidental transition: guard its choreography.
check(introJs.includes('const INTRO_HOLD_MS = 4000;'), 'The homepage intro must hold the fully visible mark and background for at least four seconds.');
const introPaintWait = introJs.indexOf('window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))');
const introHoldWait = introJs.indexOf('window.setTimeout(resolve, INTRO_HOLD_MS)');
const introCut = introJs.indexOf('const panelAnimations = [');
check(introPaintWait >= 0 && introHoldWait > introPaintWait && introCut > introHoldWait, 'The four-second hold must begin after the overlay paints and complete before either panel starts moving.');
const topIntroPanel = introCss.match(/\.tes-intro-panel-a\s*\{([^}]+)\}/)?.[1] ?? '';
const bottomIntroPanel = introCss.match(/\.tes-intro-panel-b\s*\{([^}]+)\}/)?.[1] ?? '';
check(topIntroPanel.includes('clip-path: inset(0 0 50% 0)') && bottomIntroPanel.includes('clip-path: inset(50% 0 0 0)'), 'The intro panels must form equal top and bottom halves along a horizontal midpoint.');
check(introJs.includes('duration: 620') && introJs.includes("easing: 'cubic-bezier(0.76, 0, 0.24, 1)'"), 'The horizontal cut must retain the specified 620ms duration and sharp easing curve.');
check(introJs.includes('translate3d(0, ${-viewportHeight}px, 0)') && introJs.includes('translate3d(0, ${viewportHeight}px, 0)'), 'The top and bottom intro panels must leave vertically, not diagonally.');
check(!topIntroPanel.includes('polygon(') && !bottomIntroPanel.includes('polygon('), 'The intro seam must not regress to diagonal polygon clipping.');
const introDockWait = introJs.indexOf('await dock.finished');
const introCrossfadeWait = introJs.indexOf('await Promise.allSettled([overlayLogoFade.finished, headerLogoFade.finished])');
const introHeroReveal = introJs.indexOf("root.classList.add('tes-intro-live')");
check(introDockWait >= 0 && introCrossfadeWait > introDockWait && introHeroReveal > introCrossfadeWait, 'Hero content must enter only after the logo dock and crossfade complete.');
check(layoutSource.includes('tes-intro-played-v2'), 'The revised intro must replay once for existing sessions after this update.');

async function collect(dir, extension = null) {
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await collect(path, extension));
    else if (extension === null || entry.name.endsWith(extension)) out.push(path);
  }
  return out;
}

const astroFiles = await collect(join(root, 'src'), '.astro');
for (const file of astroFiles) {
  const source = await readFile(file, 'utf8');
  const displayPath = relative(root, file);
  check(!/<img\s/i.test(source), `Raw img element found in ${displayPath}; use astro:assets Image/Picture.`);
  check(!/\sstyle\s*=/.test(source), `Inline style attribute found in ${displayPath}; use design tokens in site.css.`);
  for (const match of source.matchAll(/<Image\b([\s\S]*?)\/>/g)) {
    check(source.includes("import { Image } from 'astro:assets'"), `Astro Image must be imported from astro:assets in ${displayPath}.`);
    check(/\bsrc=/.test(match[1]), `Astro Image must declare src in ${displayPath}.`);
    check(/\bwidth=\{?\d+\}?/.test(match[1]) && /\bheight=\{?\d+\}?/.test(match[1]), `Astro Image must declare explicit width and height in ${displayPath}.`);
    check(/\balt=/.test(match[1]), `Astro Image must declare alt text in ${displayPath}.`);
  }
}

const allSourceFiles = [
  ...await collect(join(root, 'src'), '.astro'),
  ...await collect(join(root, 'src'), '.ts'),
  ...await collect(join(root, 'src'), '.mjs'),
];
for (const file of allSourceFiles) {
  const source = await readFile(file, 'utf8');
  check(!/\sstyle\s*=/.test(source), `Inline style attribute found in ${relative(root, file)}.`);
}

// All authored visual assets must live in src/assets and flow through astro:assets.
const publicFiles = await collect(join(root, 'public'));
const publicImageFiles = publicFiles.filter(file => /\.(?:png|jpe?g|webp|gif|avif|svg)$/i.test(file));
// A single same-origin SVG is retained as a CSS-only film-grain texture. It has
// no semantic content or <img> use; all actual editorial photography is imported
// through astro:assets and receives responsive variants and explicit alt text.
const publicTextureExceptions = new Set(['public/images/film-grain.svg']);
const publicImageBypasses = publicImageFiles.filter(file => !publicTextureExceptions.has(relative(root, file)));
check(publicImageBypasses.length === 0, `Public image files bypass astro:assets: ${publicImageBypasses.map(file => relative(root, file)).join(', ')}`);
const assetFiles = await collect(join(root, 'src/assets'));
const astroSources = await Promise.all(astroFiles.map(file => readFile(file, 'utf8')));
const astroSourceText = astroSources.join('\n');
for (const file of assetFiles.filter(file => /\.(?:png|jpe?g|webp|avif)$/i.test(file))) {
  const basename = file.split(/[\\/]/).pop();
  check(astroSourceText.includes(basename), `Unreferenced image asset: ${relative(root, file)}`);
}

// Basic component-orphan check: every reusable component is referenced outside its own file.
const componentFiles = await collect(join(root, 'src/components'), '.astro');
const sourceText = (await Promise.all(allSourceFiles.map(file => readFile(file, 'utf8')))).join('\n');
for (const file of componentFiles) {
  const componentName = file.split(/[\\/]/).pop().replace(/\.astro$/, '');
  const uses = sourceText.match(new RegExp(`<${componentName}(?:\\s|\\/|>)`, 'g')) ?? [];
  check(uses.length > 0, `Orphaned Astro component: ${relative(root, file)}`);
}
// Elite Design Core / Restraint Over Excess: every stylesheet class must have
// a real source reference (markup, classList mutation or a JS state string).
const classReferences = new Set();
for (const match of sourceText.matchAll(/\bclass(?:Name)?\s*=\s*([\"'`])([\s\S]*?)\1/g)) {
  for (const className of match[2].match(/[A-Za-z_][\w-]*/g) ?? []) classReferences.add(className);
}
for (const match of sourceText.matchAll(/classList\.(?:add|remove|toggle|contains)\(([^)]*)\)/g)) {
  for (const name of match[1].matchAll(/[\"']([A-Za-z_][\w-]*)[\"']/g)) classReferences.add(name[1]);
}
for (const match of sourceText.matchAll(/[\"'`]([A-Za-z_][\w-]*)[\"'`]/g)) classReferences.add(match[1]);
const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
const cssClasses = new Set([...cssWithoutComments.matchAll(/\.([A-Za-z_][\w-]*)/g)].map(match => match[1]));
for (const className of cssClasses) {
  check(classReferences.has(className), `Orphaned CSS class selector: .${className}`);
}

// Cloudflare Workers Static Assets does not execute Astro middleware for a pure
// static asset response, so static prerendered pages need their own strict header.
const staticHeaders = await readFile(join(root, 'public/_headers'), 'utf8');
check(staticHeaders.includes("Content-Security-Policy: default-src 'none'"), 'Static asset responses require a real restrictive CSP in public/_headers.');
const staticCsp = staticHeaders.split(/\r?\n/).find(line => line.includes('Content-Security-Policy:')) ?? '';
check(!/unsafe-inline|unsafe-eval|\*/.test(staticCsp), 'Static CSP must not include unsafe directives or wildcard sources.');
check(staticHeaders.includes("script-src 'self'") && staticHeaders.includes("frame-src 'none'"), 'Static CSP must allow only same-origin scripts and no external frames.');

if (failures.length) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Design audit passed: 8-step 1.25 type scale, two font tokens, 8px rhythm, tokenized vertical/horizontal spacing, reduced motion, ${astroFiles.length} Astro pages/components, sized and labelled astro:assets images, no public-image or inline-style bypasses or orphaned CSS/Astro components.`);
}
