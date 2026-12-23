import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const baseUrl = 'http://localhost:4321';
const widths = [375, 414];
const routes = [
  { path: '/', name: 'home' },
  { path: '/about', name: 'about' },
  { path: '/contact', name: 'contact' },
  { path: '/contribute', name: 'contribute' },
  { path: '/copyright', name: 'copyright' },
  { path: '/discover', name: 'discover' },
  { path: '/essays', name: 'essays' },
  { path: '/essays/visual-test-essay', name: 'essay-detail' },
  { path: '/guidelines', name: 'guidelines' },
  { path: '/privacy', name: 'privacy' },
  { path: '/saved', name: 'saved' },
  { path: '/preview/sample-essay', name: 'sample-essay' },
  { path: '/definitely-not-a-page', name: 'not-found', expectedStatus: 404 },
  { path: '/essays/not-a-real-essay', name: 'essay-not-found', expectedStatus: 404 },
];
const failures = [];
const records = [];
await mkdir('artifacts', { recursive: true });

async function verifyMobileMenu(page, route, width) {
  const failures = [];
  const menu = page.locator('.menu-disclosure');
  const summary = menu.locator('summary');
  if (!(await summary.isVisible())) {
    return [`${route.path} at ${width}px does not expose the mobile menu control`];
  }

  const isOpen = () => menu.evaluate(node => node.open);
  if (await isOpen()) failures.push(`${route.path} at ${width}px initializes the navigation menu open`);

  await summary.click();
  if (!(await isOpen())) failures.push(`${route.path} at ${width}px did not open from the menu control`);
  else await page.screenshot({
    path: `artifacts/menu-open-${route.name}-${width}.png`,
    fullPage: false,
    animations: 'disabled',
  });

  // Outside press must close an open disclosure.
  await page.locator('main').click({ position: { x: 6, y: 6 } });
  if (await isOpen()) failures.push(`${route.path} at ${width}px did not close after an outside click`);

  // Escape must close the disclosure and return focus to the summary.
  await summary.click();
  await page.keyboard.press('Escape');
  if (await isOpen()) failures.push(`${route.path} at ${width}px did not close on Escape`);
  const focusReturned = await summary.evaluate(node => document.activeElement === node);
  if (!focusReturned) failures.push(`${route.path} at ${width}px did not return focus to the menu control after Escape`);

  // Follow a real same-origin navigation from an open menu and confirm the
  // destination starts with a closed disclosure.
  const destination = route.path === '/essays' ? '/about' : '/essays';
  await summary.click();
  await Promise.all([
    page.waitForURL(url => url.pathname === destination, { timeout: 15000 }),
    menu.locator(`a[href="${destination}"]`).click(),
  ]);
  const destinationOpen = await page.locator('.menu-disclosure').evaluate(node => node.open);
  if (destinationOpen) failures.push(`${route.path} at ${width}px navigated to ${destination} with the menu still open`);

  if (!failures.length) console.log(`MENU CHECK PASS: ${route.path} at ${width}px — closed by default, tap opens, outside tap closes, Escape closes/restores focus, and destination route starts closed.`);
  return failures;
}

const browser = await chromium.launch({ headless: true });
try {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const pageErrors = [];
    page.on('pageerror', error => {
      // Chromium may abort an in-flight native view transition during a
      // viewport resize/navigation; that browser lifecycle notice is not a
      // page JavaScript exception.
      if (!/Transition was aborted because of invalid state|Transition was aborted because of invalid state\. Viewport size changed/.test(error.message)) {
        pageErrors.push(error.message);
      }
    });

    for (const route of routes) {
      const response = await page.goto(new URL(route.path, baseUrl).href, { waitUntil: 'networkidle', timeout: 45000 });
      const expectedStatus = route.expectedStatus ?? 200;
      if (!response || response.status() !== expectedStatus) {
        failures.push(`${route.path} at ${width}px returned ${response?.status() ?? 'no response'}, expected ${expectedStatus}`);
      }

      await page.evaluate(async () => {
        const lazyImages = [...document.querySelectorAll('img[loading="lazy"]')];
        lazyImages.forEach(image => { image.loading = 'eager'; });
        await Promise.all([...document.images].map(image => image.decode().catch(() => null)));
      });
      await page.screenshot({ path: `artifacts/${route.name}-${width}.png`, fullPage: true, animations: 'disabled' });
      const metrics = await page.evaluate(() => {
        const selectors = [
          '.reading-room-hero',
          '.home-invitation',
          '.about-page-layout',
          '.library-hero-with-image',
        ];
        const sections = {};
        for (const selector of selectors) {
          const node = document.querySelector(selector);
          if (!node) continue;
          const rect = node.getBoundingClientRect();
          const before = getComputedStyle(node, '::before');
          const image = node.querySelector('img') || (selector === '.reading-room-hero' ? document.querySelector('.home-hero-photo') : null);
          sections[selector] = {
            left: Math.round(rect.left * 10) / 10,
            width: Math.round(rect.width * 10) / 10,
            right: Math.round(rect.right * 10) / 10,
            height: Math.round(rect.height * 10) / 10,
            scrim: before.backgroundImage,
            image: image ? {
              position: getComputedStyle(image).position,
              objectFit: getComputedStyle(image).objectFit,
              objectPosition: getComputedStyle(image).objectPosition,
              naturalWidth: image.naturalWidth,
              naturalHeight: image.naturalHeight,
              rectWidth: Math.round(image.getBoundingClientRect().width * 10) / 10,
              rectHeight: Math.round(image.getBoundingClientRect().height * 10) / 10,
            } : null,
          };
        }
        const containerSelectors = {
          main: 'main > .page-container',
          header: '.site-header > .page-container',
          footer: '.site-footer > .footer-inner',
          footerBottom: '.site-footer > .footer-bottom',
        };
        const layoutContainers = {};
        for (const [name, selector] of Object.entries(containerSelectors)) {
          const node = document.querySelector(selector);
          if (!node) continue;
          const rect = node.getBoundingClientRect();
          layoutContainers[name] = {
            left: Math.round(rect.left * 10) / 10,
            width: Math.round(rect.width * 10) / 10,
            right: Math.round(rect.right * 10) / 10,
          };
        }
        const contentSelectors = [
          '.page-hero:not(.full-bleed)',
          '.section',
          '.browse-layout',
          '.form-page',
          '.home-library',
          '.reading-room-hero-content',
          '.home-invitation-content',
          '.about-page-copy',
          '.library-hero-copy',
        ];
        const alignedContent = [];
        for (const selector of contentSelectors) {
          for (const [index, node] of [...document.querySelectorAll(selector)].entries()) {
            const rect = node.getBoundingClientRect();
            alignedContent.push({
              selector,
              index,
              left: Math.round(rect.left * 10) / 10,
              width: Math.round(rect.width * 10) / 10,
            });
          }
        }
        return {
          viewportWidth: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          title: document.querySelector('h1')?.textContent?.trim() ?? null,
          layoutContainers,
          alignedContent,
          sections,
        };
      });
      const record = { route: route.path, width, status: response?.status() ?? null, ...metrics, pageErrors };
      records.push(record);
      console.log(JSON.stringify(record));
      if (metrics.documentWidth > width || metrics.bodyWidth > width) {
        failures.push(`${route.path} at ${width}px has horizontal overflow (document ${metrics.documentWidth}px, body ${metrics.bodyWidth}px)`);
      }
      const canonicalWidth = Math.min(width - 32, 1216);
      const canonicalLeft = (width - canonicalWidth) / 2;
      for (const [name, container] of Object.entries(metrics.layoutContainers)) {
        if (Math.abs(container.left - canonicalLeft) > 1 || Math.abs(container.width - canonicalWidth) > 1) {
          failures.push(`${route.path} at ${width}px has inconsistent ${name} container (${container.left}px, ${container.width}px); expected ${canonicalLeft}px, ${canonicalWidth}px`);
        }
      }
      for (const item of metrics.alignedContent) {
        if (Math.abs(item.left - canonicalLeft) > 1 || Math.abs(item.width - canonicalWidth) > 1) {
          failures.push(`${route.path} at ${width}px has misaligned ${item.selector} (${item.left}px, ${item.width}px); expected shared container ${canonicalLeft}px, ${canonicalWidth}px`);
        }
      }
      for (const [selector, section] of Object.entries(metrics.sections)) {
        if (!section.image) continue;
        if (!section.image.naturalWidth) failures.push(`${route.path} at ${width}px did not load the background image for ${selector}`);
        if (section.image.position !== 'absolute' || section.image.objectFit !== 'cover') {
          failures.push(`${route.path} at ${width}px has an incorrect background-image treatment for ${selector}`);
        }
        if (section.image.rectWidth < section.width - 2 || section.image.rectHeight < section.height - 2) {
          failures.push(`${route.path} at ${width}px has a background image that does not cover ${selector} (${section.image.rectWidth}×${section.image.rectHeight} vs section ${section.width}×${section.height})`);
        }
      }
      if (pageErrors.length) failures.push(`${route.path} at ${width}px had browser errors: ${pageErrors.join('; ')}`);
      failures.push(...await verifyMobileMenu(page, route, width));
    }
    await page.close();
  }
} finally {
  await browser.close();
}

await import('node:fs/promises').then(({ writeFile }) => writeFile('artifacts/metrics.json', JSON.stringify(records, null, 2)));
if (failures.length) {
  console.error('VISUAL CHECK FAILURES:\n' + failures.map(item => '- ' + item).join('\n'));
  process.exitCode = 1;
} else {
  console.log('All mobile route renders completed without horizontal overflow or uncaught browser errors.');
}
