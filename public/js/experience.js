(() => {
  if (document.documentElement.dataset.tesExperienceInstalled === 'true') return;
  document.documentElement.dataset.tesExperienceInstalled = 'true';

  let pageController = null;
  let observers = [];
  let introStarted = false;
  let activeIntroAnimations = [];
  let activeIntroToken = null;

  const abortPage = () => {
    pageController?.abort();
    pageController = null;
    observers.forEach((observer) => observer.disconnect());
    observers = [];
  };

  const observeOnce = (target, callback, threshold = 0.15) => {
    if (!('IntersectionObserver' in window)) {
      callback(target);
      return null;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        callback(entry.target);
      });
    }, { threshold });
    observers.push(observer);
    observer.observe(target);
    return observer;
  };

  const refreshPersistentHeader = () => {
    const header = document.querySelector('[data-scroll-header]');
    if (!header) return;
    const currentPageKey = document.body.dataset.page || '';
    header.querySelectorAll('nav a[data-nav-key]').forEach((link) => {
      if (link.dataset.navKey === currentPageKey) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  };

  const initialiseStickyHeader = (signal) => {
    const header = document.querySelector('[data-scroll-header]');
    const sentinel = document.querySelector('[data-header-sentinel]');
    if (!header || !sentinel) return;

    const update = (scrolled) => header.classList.toggle('scrolled', scrolled);
    update(window.scrollY > 0);
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => update(!entry.isIntersecting));
      }, { threshold: 0 });
      observers.push(observer);
      observer.observe(sentinel);
    } else {
      const onScroll = () => update(window.scrollY > 0);
      window.addEventListener('scroll', onScroll, { passive: true, signal });
      onScroll();
    }
  };

  const initialiseComboboxes = (signal) => {
    const pending = new Set(document.querySelectorAll('[data-combobox]'));
    let comboObserver = null;

    const setup = (combobox) => {
      if (!pending.has(combobox)) return;
      pending.delete(combobox);
      comboObserver?.unobserve(combobox);
      const input = combobox.querySelector('[data-combobox-input]');
      const valueField = combobox.querySelector('[data-combobox-value]');
      const panel = combobox.querySelector('[data-combobox-panel]');
      const empty = combobox.querySelector('[data-combobox-empty]');
      if (!input || !valueField || !panel) return;

      const options = Array.from(combobox.querySelectorAll('[data-combobox-option]'));
      const allowCustom = combobox.dataset.allowCustom === 'true';
      const normalise = (value) => String(value || '').normalize('NFKD').toLocaleLowerCase().trim();
      const indexed = options.map((node) => ({
        node,
        label: node.dataset.searchLabel || normalise(node.dataset.label || node.textContent),
        value: node.dataset.searchValue || normalise(node.dataset.value),
      }));
      let activeIndex = -1;
      let selectedOption = indexed.find((entry) => entry.node.getAttribute('aria-selected') === 'true')?.node || null;
      const visible = () => indexed.filter((entry) => !entry.node.hidden);

      const updateSelection = () => {
        const typed = normalise(input.value);
        const match = indexed.find((entry) => entry.label === typed || entry.value === typed);
        if (match) {
          valueField.value = match.node.dataset.value || '';
          input.setCustomValidity('');
        } else if (allowCustom) {
          valueField.value = input.value.trim();
          input.setCustomValidity('');
        } else {
          valueField.value = '';
          input.setCustomValidity(input.value.trim() ? 'Choose an option from the list.' : '');
        }
        const nextSelected = match?.node || null;
        if (selectedOption !== nextSelected) {
          selectedOption?.setAttribute('aria-selected', 'false');
          nextSelected?.setAttribute('aria-selected', 'true');
          selectedOption = nextSelected;
        }
      };

      const filterOptions = () => {
        const query = normalise(input.value);
        const chosen = indexed.find((entry) => entry.node.dataset.value === valueField.value);
        const needle = chosen && chosen.label === query ? '' : query;
        let count = 0;
        indexed.forEach((entry) => {
          const match = !needle || entry.label.includes(needle) || entry.value.includes(needle);
          entry.node.hidden = !match;
          entry.node.removeAttribute('data-active');
          if (match) count += 1;
        });
        if (empty) empty.hidden = count > 0;
        activeIndex = -1;
      };

      const setOpen = (open) => {
        combobox.dataset.open = String(open);
        input.setAttribute('aria-expanded', String(open));
        panel.setAttribute('aria-hidden', String(!open));
        if (open) filterOptions();
        else {
          activeIndex = -1;
          input.removeAttribute('aria-activedescendant');
          options.forEach((node) => node.removeAttribute('data-active'));
        }
      };

      const setActive = (index) => {
        const candidates = visible();
        if (!candidates.length) return;
        activeIndex = Math.max(0, Math.min(index, candidates.length - 1));
        candidates.forEach((entry, i) => entry.node.toggleAttribute('data-active', i === activeIndex));
        const node = candidates[activeIndex].node;
        input.setAttribute('aria-activedescendant', node.id || '');
        node.scrollIntoView({ block: 'nearest' });
      };

      const choose = (node) => {
        if (!node || node.hidden) return;
        input.value = node.dataset.label || node.textContent.trim();
        valueField.value = node.dataset.value || '';
        input.setCustomValidity('');
        selectedOption?.setAttribute('aria-selected', 'false');
        node.setAttribute('aria-selected', 'true');
        selectedOption = node;
        setOpen(false);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.focus();
      };

      input.addEventListener('focus', () => setOpen(true), { signal });
      input.addEventListener('click', () => setOpen(true), { signal });
      input.addEventListener('input', () => {
        updateSelection();
        if (combobox.dataset.open !== 'true') setOpen(true);
        else filterOptions();
      }, { signal });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          if (combobox.dataset.open !== 'true') setOpen(true);
          setActive(activeIndex + 1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          if (combobox.dataset.open !== 'true') setOpen(true);
          setActive(activeIndex < 0 ? visible().length - 1 : activeIndex - 1);
        } else if (event.key === 'Enter' && combobox.dataset.open === 'true') {
          event.preventDefault();
          const candidates = visible();
          if (activeIndex >= 0 && candidates[activeIndex]) {
            event.preventDefault();
            choose(candidates[activeIndex].node);
          } else if (candidates.length === 1) {
            event.preventDefault();
            choose(candidates[0].node);
          } else updateSelection();
        } else if (event.key === 'Escape' && combobox.dataset.open === 'true') {
          event.preventDefault();
          setOpen(false);
          input.value = indexed.find((entry) => entry.node.dataset.value === valueField.value)?.node.dataset.label
            || (allowCustom ? valueField.value : '');
        }
      }, { signal });

      panel.addEventListener('pointerdown', (event) => {
        if (event.target instanceof Element && event.target.closest('[data-combobox-option]')) event.preventDefault();
      }, { signal });
      panel.addEventListener('click', (event) => {
        if (!(event.target instanceof Element)) return;
        const option = event.target.closest('[data-combobox-option]');
        if (option && panel.contains(option)) choose(option);
      }, { signal });

      input.addEventListener('blur', () => {
        window.setTimeout(() => {
          if (!combobox.contains(document.activeElement)) setOpen(false);
        }, 120);
      }, { signal });
      input.closest('form')?.addEventListener('reset', () => {
        window.requestAnimationFrame(() => {
          input.value = indexed.find((entry) => entry.node.dataset.value === valueField.value)?.node.dataset.label
            || (allowCustom ? valueField.value : '');
          input.setCustomValidity('');
          const nextSelected = options.find((node) => node.dataset.value === valueField.value) || null;
          selectedOption?.setAttribute('aria-selected', 'false');
          nextSelected?.setAttribute('aria-selected', 'true');
          selectedOption = nextSelected;
          setOpen(false);
        });
      }, { signal });

      updateSelection();
      if (document.activeElement === input) setOpen(true);
    };

    if ('IntersectionObserver' in window) {
      comboObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setup(entry.target);
        });
      }, { threshold: 0 });
      observers.push(comboObserver);
      pending.forEach((combobox) => comboObserver.observe(combobox));
    } else {
      pending.forEach(setup);
    }
    pending.forEach((combobox) => {
      combobox.addEventListener('focusin', () => setup(combobox), { once: true, signal });
    });

    document.addEventListener('pointerdown', (event) => {
      if (!(event.target instanceof Element)) return;
      document.querySelectorAll('[data-combobox][data-open="true"]').forEach((combobox) => {
        if (combobox.contains(event.target)) return;
        combobox.dataset.open = 'false';
        const input = combobox.querySelector('[data-combobox-input]');
        input?.setAttribute('aria-expanded', 'false');
        input?.removeAttribute('aria-activedescendant');
        combobox.querySelector('[data-combobox-panel]')?.setAttribute('aria-hidden', 'true');
        combobox.querySelectorAll('[data-combobox-option]').forEach((node) => node.removeAttribute('data-active'));
      });
    }, { signal });
  };

  const initialiseReveals = () => {
    const targets = document.querySelectorAll(
      '[data-reveal], .site-footer, .discovery-group, .discovery-link, .browse-layout, .essay-card, .home-story, .form-page .form-aside, .form-page .form-section, main .prose-block, main .related-section, main .removal-box'
    );
    targets.forEach((element) => {
      const siblingTargets = Array.from(element.parentElement?.children || [])
        .filter((sibling) => sibling.matches('[data-reveal], .discovery-group, .discovery-link, .essay-card, .home-story, .form-section, .prose-block, .related-section, .removal-box'));
      const siblingIndex = siblingTargets.indexOf(element);
      if (siblingIndex >= 0) element.dataset.revealOrder = String(siblingIndex % 3);
      element.classList.remove('tes-revealed');
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        element.classList.remove('tes-reveal-pending');
        return;
      }
      element.classList.add('tes-reveal-pending');
      observeOnce(element, (target) => target.classList.add('tes-revealed'));
    });
  };

  const initialiseCounters = () => {
    document.querySelectorAll('[data-count-up]').forEach((node) => {
      const target = Math.max(0, Number(node.dataset.countUp || 0));
      if (!target || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
        node.textContent = String(target);
        return;
      }
      node.textContent = '0';
      let started = false;
      observeOnce(node, () => {
        if (started) return;
        started = true;
        const startTime = performance.now();
        const tick = (now) => {
          const progress = Math.min(1, (now - startTime) / 700);
          const eased = 1 - Math.pow(1 - progress, 3);
          node.textContent = String(Math.round(target * eased));
          if (progress < 1) requestAnimationFrame(tick);
          else node.textContent = String(target);
        };
        requestAnimationFrame(tick);
      });
    });
  };

  const initialiseParallax = (signal) => {
    const hero = document.querySelector('[data-cinematic-hero]');
    const media = hero?.querySelector('[data-hero-parallax]');
    if (!hero || !media || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let queued = false;
    const update = () => {
      queued = false;
      const travelled = Math.max(0, -hero.getBoundingClientRect().top);
      const step = Math.max(0, Math.min(4, Math.round(Math.min(36, travelled * 0.35) / 9)));
      media.classList.remove('tes-parallax-1', 'tes-parallax-2', 'tes-parallax-3', 'tes-parallax-4');
      if (step) media.classList.add(`tes-parallax-${step}`);
    };
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };
    window.addEventListener('scroll', schedule, { passive: true, signal });
    window.addEventListener('resize', schedule, { passive: true, signal });
    update();
  };

  const initialiseMagneticButtons = (signal) => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const buttons = Array.from(document.querySelectorAll('.home-action-primary, .home-action-secondary, .home-invitation-link, .submit-button, .button-primary, .nav-cta'));
    const classes = [
      'tes-magnet-x-neg2', 'tes-magnet-x-neg1', 'tes-magnet-x-pos1', 'tes-magnet-x-pos2',
      'tes-magnet-y-neg2', 'tes-magnet-y-neg1', 'tes-magnet-y-pos1', 'tes-magnet-y-pos2',
    ];
    const quantize = (value) => value <= -4.5 ? 'neg2' : value <= -1.5 ? 'neg1'
      : value >= 4.5 ? 'pos2' : value >= 1.5 ? 'pos1' : '0';
    document.addEventListener('pointermove', (event) => {
      buttons.forEach((button) => {
        if (button.matches(':disabled')) return;
        const rect = button.getBoundingClientRect();
        const xNear = Math.max(rect.left, Math.min(event.clientX, rect.right));
        const yNear = Math.max(rect.top, Math.min(event.clientY, rect.bottom));
        if (Math.hypot(event.clientX - xNear, event.clientY - yNear) > 40) {
          button.classList.remove(...classes);
          return;
        }
        const x = Math.max(-7, Math.min(7, (event.clientX - (rect.left + rect.width / 2)) * 0.12));
        const y = Math.max(-7, Math.min(7, (event.clientY - (rect.top + rect.height / 2)) * 0.12));
        button.classList.remove(...classes);
        const xState = quantize(x);
        const yState = quantize(y);
        if (xState !== '0') button.classList.add(`tes-magnet-x-${xState}`);
        if (yState !== '0') button.classList.add(`tes-magnet-y-${yState}`);
      });
    }, { passive: true, signal });
  };

  const showFinalIntroState = () => {
    const root = document.documentElement;
    activeIntroToken = null;
    root.dataset.tesIntro = 'done';
    document.querySelector('[data-header-logo]')?.classList.add('tes-header-logo-visible');
    document.querySelector('[data-tes-intro-overlay]')?.remove();
  };

  const playIntro = async () => {
    if (introStarted) return;
    const root = document.documentElement;
    const overlay = document.querySelector('[data-tes-intro-overlay]');
    const panelA = overlay?.querySelector('[data-intro-panel="a"]');
    const panelB = overlay?.querySelector('[data-intro-panel="b"]');
    const introLogo = overlay?.querySelector('[data-intro-logo]');
    const headerLogo = document.querySelector('[data-header-logo]');
    if (!overlay || !panelA || !panelB || !introLogo || !headerLogo) {
      showFinalIntroState();
      return;
    }
    introStarted = true;
    const introToken = {};
    activeIntroToken = introToken;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !introLogo.animate) {
      showFinalIntroState();
      return;
    }

    const panelOptions = {
      duration: 620,
      easing: 'cubic-bezier(0.76, 0, 0.24, 1)',
      fill: 'forwards',
    };
    const seamOffset = window.innerWidth <= 480 ? 0.68 : window.innerWidth <= 899 ? 0.4 : 0.2;
    const deltaX = window.innerWidth * 1.3;
    const deltaY = deltaX * seamOffset * window.innerWidth / Math.max(1, window.innerHeight);
    const panelAnimations = [
      panelA.animate([
        { transform: 'translate3d(0, 0, 0)' },
        { transform: `translate3d(${-deltaX}px, ${-deltaY}px, 0)` },
      ], panelOptions),
      panelB.animate([
        { transform: 'translate3d(0, 0, 0)' },
        { transform: `translate3d(${deltaX}px, ${deltaY}px, 0)` },
      ], panelOptions),
    ];
    activeIntroAnimations = [...panelAnimations];
    try { await Promise.all(panelAnimations.map((animation) => animation.finished)); }
    catch { showFinalIntroState(); return; }
    if (activeIntroToken !== introToken) return;

    await new Promise((resolve) => window.setTimeout(resolve, 180));
    if (activeIntroToken !== introToken) return;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const logoRect = introLogo.getBoundingClientRect();
    const targetRect = headerLogo.getBoundingClientRect();
    const startScale = viewportWidth <= 480 ? 1.8 : viewportWidth <= 768 ? 2.7 : 3.4;
    const baseWidth = logoRect.width / startScale;
    const baseHeight = logoRect.height / startScale;
    const scaleX = targetRect.width / Math.max(1, baseWidth);
    const scaleY = targetRect.height / Math.max(1, baseHeight);
    const dx = targetRect.left + targetRect.width / 2 - viewportWidth / 2;
    const dy = targetRect.top + targetRect.height / 2 - viewportHeight / 2;
    const startTransform = `translate(-50%, -50%) scale(${startScale})`;
    const finalTransform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${scaleX}, ${scaleY})`;

    const dock = introLogo.animate([
      { transform: startTransform },
      { transform: finalTransform },
    ], {
      duration: 550,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    });
    const overlayLogoFade = introLogo.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 100, delay: 450, easing: 'linear', fill: 'forwards' },
    );
    const headerLogoFade = headerLogo.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 100, delay: 450, easing: 'linear', fill: 'forwards' },
    );
    activeIntroAnimations = [dock, overlayLogoFade, headerLogoFade];

    window.setTimeout(() => {
      if (activeIntroToken === introToken) root.classList.add('tes-intro-live');
    }, 440);

    try { await dock.finished; }
    catch { /* Navigation or reduced motion may cancel the dock. */ }
    if (activeIntroToken !== introToken) return;
    await Promise.allSettled([overlayLogoFade.finished, headerLogoFade.finished]);
    root.dataset.tesIntro = 'done';
    headerLogo.classList.add('tes-header-logo-visible');
    headerLogoFade.cancel();
    overlay.remove();
    activeIntroAnimations = [];
    activeIntroToken = null;
  };

  const syncPageIdentity = () => {
    const page = document.querySelector('meta[name="tes-page"]')?.content;
    if (page) document.body.dataset.page = page;
    return page || document.body.dataset.page || '';
  };

  const restorePageAfterSwap = () => {
    const page = syncPageIdentity();
    const direction = document.documentElement.dataset.astroTransition;

    // A link-driven return to Home should open at its beginning, not inherit
    // the scroll offset of the page that was just left. History Back keeps
    // Astro's native scroll restoration so readers return to their old place.
    if (page === 'home' && direction !== 'back') {
      window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    }
  };

  const initPage = () => {
    syncPageIdentity();
    abortPage();
    pageController = new AbortController();
    const signal = pageController.signal;
    refreshPersistentHeader();
    initialiseStickyHeader(signal);
    initialiseComboboxes(signal);
    initialiseReveals();
    initialiseCounters();
    initialiseParallax(signal);
    initialiseMagneticButtons(signal);

    const root = document.documentElement;
    if (root.dataset.tesIntro === 'pending' && document.body.dataset.page === 'home') {
      void playIntro();
    } else {
      const logo = document.querySelector('[data-header-logo]');
      if (logo) logo.classList.add('tes-header-logo-visible');
      document.querySelector('[data-tes-intro-overlay]')?.remove();
    }
  };

  document.addEventListener('astro:before-swap', () => {
    abortPage();
    const root = document.documentElement;
    if (root.dataset.tesIntro === 'pending') {
      activeIntroToken = null;
      activeIntroAnimations.forEach((animation) => animation.cancel());
      activeIntroAnimations = [];
      showFinalIntroState();
    }
    root.classList.remove('tes-intro-live');
  });
  document.addEventListener('astro:after-swap', restorePageAfterSwap);
  document.addEventListener('astro:page-load', initPage);
})();
