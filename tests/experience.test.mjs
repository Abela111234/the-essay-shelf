import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const experienceScript = await readFile(new URL('../public/js/experience.js', import.meta.url), 'utf8');

const createNavigationHarness = ({ page, direction, initialPage = 'contribute' }) => {
  const listeners = new Map();
  const scrollCalls = [];
  const document = {
    documentElement: {
      dataset: { astroTransition: direction },
      classList: { remove() {} },
    },
    body: { dataset: { page: initialPage } },
    querySelector(selector) {
      return selector === 'meta[name="tes-page"]' ? { content: page } : null;
    },
    addEventListener(name, listener) {
      listeners.set(name, listener);
    },
  };
  const window = {
    scrollTo(options) {
      scrollCalls.push(options);
    },
  };

  runInNewContext(experienceScript, { document, window });
  return { document, listeners, scrollCalls };
};

test('Astro after-swap restores the incoming page identity before page-specific behavior runs', () => {
  const { document, listeners, scrollCalls } = createNavigationHarness({
    page: 'home',
    direction: 'forward',
  });

  listeners.get('astro:after-swap')();

  assert.equal(document.body.dataset.page, 'home');
  assert.equal(scrollCalls.length, 1);
  assert.equal(scrollCalls[0].top, 0);
  assert.equal(scrollCalls[0].left, 0);
  assert.equal(scrollCalls[0].behavior, 'instant');
});

test('returning to Home through browser Back preserves Astro scroll restoration', () => {
  const { document, listeners, scrollCalls } = createNavigationHarness({
    page: 'home',
    direction: 'back',
  });

  listeners.get('astro:after-swap')();

  assert.equal(document.body.dataset.page, 'home');
  assert.equal(scrollCalls.length, 0);
});

test('non-home navigation updates page identity without forcing a scroll reset', () => {
  const { document, listeners, scrollCalls } = createNavigationHarness({
    page: 'contribute',
    direction: 'forward',
  });

  listeners.get('astro:after-swap')();

  assert.equal(document.body.dataset.page, 'contribute');
  assert.equal(scrollCalls.length, 0);
});
