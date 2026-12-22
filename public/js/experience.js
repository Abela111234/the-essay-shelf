(() => {
  document.querySelectorAll('.cinema-backdrop img, .home-image-break > img').forEach((img) => {
    if (img.complete && img.naturalWidth === 0) img.hidden = true;
    img.addEventListener('error', () => { img.hidden = true; });
  });
  const hero = document.querySelector('[data-cinema-hero]');
  if (!hero) return;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;
  let queued = false;
  const update = () => {
    queued = false;
    const height = Math.max(1, hero.offsetHeight);
    const progress = Math.min(1, Math.max(0, window.scrollY / (height * .72)));
    hero.style.setProperty('--hero-progress', progress.toFixed(3));
  };
  const onScroll = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
})();
