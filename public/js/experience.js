(() => {
  const images = document.querySelectorAll('.cinema-backdrop img, .home-image-break > img');
  images.forEach((img) => {
    if (img.complete && img.naturalWidth === 0) img.hidden = true;
    img.addEventListener('error', () => { img.hidden = true; });
  });

  const header = document.querySelector('[data-scroll-header]');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (header && !reduceMotion) {
    let previousY = window.scrollY;
    let previousTime = performance.now();
    let direction = 0;
    let distance = 0;
    let queued = false;

    const reveal = () => {
      header.classList.remove('is-hidden');
    };

    header.addEventListener('focusin', reveal);
    header.addEventListener('pointerenter', reveal);

    const updateHeader = () => {
      queued = false;
      const y = Math.max(0, window.scrollY);
      const now = performance.now();
      const delta = y - previousY;
      const elapsed = Math.max(1, now - previousTime);
      previousY = y;
      previousTime = now;

      const speed = Math.abs(delta) / elapsed;
      const duration = Math.max(150, Math.min(360, 360 - speed * 85));
      header.style.setProperty('--header-motion', `${duration.toFixed(0)}ms`);
      header.classList.toggle('is-scrolled', y > 12);

      if (y < 56) {
        direction = 0;
        distance = 0;
        reveal();
        return;
      }

      const nextDirection = Math.sign(delta);
      if (!nextDirection) return;
      if (nextDirection !== direction) {
        direction = nextDirection;
        distance = 0;
      }
      distance += Math.abs(delta);

      if (direction > 0 && distance > 12) {
        header.classList.add('is-hidden');
      } else if (direction < 0 && distance > 7) {
        reveal();
      }
    };

    const onScroll = () => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(updateHeader);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
  }

  const hero = document.querySelector('[data-cinema-hero]');
  if (hero && !reduceMotion) {
    let queued = false;
    const updateHero = () => {
      queued = false;
      const height = Math.max(1, hero.offsetHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / (height * .72)));
      hero.style.setProperty('--hero-progress', progress.toFixed(3));
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(updateHero);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateHero();
  }
})();
