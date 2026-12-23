(() => {
  if (document.documentElement.dataset.tesExperienceInstalled === 'true') return;
  document.documentElement.dataset.tesExperienceInstalled = 'true';

  let pageController = null;
  let observers = [];
  let introStarted = false;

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
    const currentPath = window.location.pathname.replace(/\\/$/, '') || '/';
    header.querySelectorAll('nav a[href]').forEach((link) => {
      const url = new URL(link.href, window.location.origin);
      const path = url.pathname.replace(/\\/$/, '') || '/';
      const active = path === currentPath && url.origin === window.location.origin;
      if (active) link.setAttribute('aria-current', 'page');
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
    document.querySelectorAll('[data-combobox]').forEach((combobox) => {
      const input = combobox.querySelector('[data-combobox-input]');
      const valueField = combobox.querySelector('[data-combobox-value]');
      const panel = combobox.querySelector('[data-combobox-panel]');
      const options = Array.from(combobox.querySelectorAll('[data-combobox-option]'));
      const empty = combobox.querySelector('[data-combobox-empty]');
      if (!input || !valueField || !panel) return;

      const allowCustom = combobox.dataset.allowCustom === 'true';
      const normalise = (value) => String(value || '').normalize('NFKD')
        .replace(/[\\u0300-\\u036f]/g, '').toLocaleLowerCase().trim();
      let activeIndex = -1;
      const visibleOptions = () => options.filter((option) => !option.hidden);

      const updateSelection = () => {
        const typed = input.value.trim();
        const typedNormal = normalise(typed);
        const match = options.find((option) =>
          normalise(option.dataset.value) === typedNormal
          || normalise(option.dataset.label || option.textContent) === typedNormal
        );
        if (match) {
          valueField.value = match.dataset.value || '';
          input.setCustomValidity('');
        } else if (allowCustom) {
          valueField.value = typed;
          input.setCustomValidity('');
        } else {
          valueField.value = '';
          input.setCustomValidity(typed ? 'Choose an option from the list.' : '');
        }
        options.forEach((option) => option.setAttribute('aria-selected', String(option === match)));
      };

      const filterOptions = () => {
        const query = normalise(input.value);
        const currentLabel = options.find((option) => option.dataset.value === valueField.value)?.dataset.label;
        const effectiveQuery = currentLabel && normalise(currentLabel) === query ? '' : query;
        let count = 0;
        options.forEach((option) => {
          const matches = !effectiveQuery
            || normalise(option.dataset.label || option.textContent).includes(effectiveQuery)
            || normalise(option.dataset.value).includes(effectiveQuery);
          option.hidden = !matches;
          option.toggleAttribute('data-active', false);
          if (matches) count += 1;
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
          options.forEach((option) => option.removeAttribute('data-active'));
        }
      };

      const setActive = (index) => {
        const visible = visibleOptions();
        if (!visible.length) return;
        activeIndex = Math.max(0, Math.min(index, visible.length - 1));
        visible.forEach((option, i) => option.toggleAttribute('data-active', i === activeIndex));
        const active = visible[activeIndex];
        input.setAttribute('aria-activedescendant', active.id || '');
        active.scrollIntoView({ block: 'nearest' });
      };

      const choose = (option) => {
        if (!option || option.hidden) return;
        input.value = option.dataset.label || option.textContent.trim();
        valueField.value = option.dataset.value || '';
        input.setCustomValidity('');
        options.forEach((item) => item.setAttribute('aria-selected', String(item === option)));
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
          setActive(activeIndex < 0 ? visibleOptions().length - 1 : activeIndex - 1);
        } else if (event.key === 'Enter' && combobox.dataset.open === 'true') {
          const visible = visibleOptions();
          if (activeIndex >= 0 && visible[activeIndex]) {
            event.preventDefault();
            choose(visible[activeIndex]);
          } else if (visible.length === 1) {
            event.preventDefault();
            choose(visible[0]);
          } else updateSelection();
        } else if (event.key === 'Escape' && combobox.dataset.open === 'true') {
          event.preventDefault();
          setOpen(false);
          input.value = options.find((option) => option.dataset.value === valueField.value)?.dataset.label
            || (allowCustom ? valueField.value : '');
        }
      }, { signal });
      options.forEach((option) => {
        option.addEventListener('pointerdown', (event) => event.preventDefault(), { signal });
        option.addEventListener('click', () => choose(option), { signal });
      });
      input.addEventListener('blur', () => {
        window.setTimeout(() => {
          if (!combobox.contains(document.activeElement)) setOpen(false);
        }, 120);
      }, { signal });
      input.closest('form')?.addEventListener('reset', () => {
        window.requestAnimationFrame(() => {
          input.value = options.find((option) => option.dataset.value === valueField.value)?.dataset.label
            || (allowCustom ? valueField.value : '');
          input.setCustomValidity('');
          options.forEach((option) => option.setAttribute('aria-selected', String(option.dataset.value === valueField.value)));
          setOpen(false);
        });
      }, { signal });
      updateSelection();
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
        combobox.querySelectorAll('[data-combobox-option]').forEach((option) => option.removeAttribute('data-active'));
      });
    }, { signal });
  };

  const initialiseReveals = () => {
    const targets = document.querySelectorAll(
      '[data-reveal], .site-footer, .discovery-group, .browse-layout, .form-page .form-aside, .form-page .form-section, main .prose-block, main .related-section, main .removal-box'
    );
    targets.forEach((element) => {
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
    const buttons = Array.from(document.querySelectorAll('.home-action-primary, .home-invitation-link, .submit-button'));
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
    const panelAnimations = [
      panelA.animate([
        { transform: 'translate3d(0, 0, 0)' },
        { transform: 'translate3d(-125vw, -125vh, 0)' },
      ], panelOptions),
      panelB.animate([
        { transform: 'translate3d(0, 0, 0)' },
        { transform: 'translate3d(125vw, 125vh, 0)' },
      ], panelOptions),
    ];
    try { await Promise.all(panelAnimations.map((animation) => animation.finished)); }
    catch { showFinalIntroState(); return; }

    await new Promise((resolve) => window.setTimeout(resolve, 180));

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const logoRect = introLogo.getBoundingClientRect();
    const targetRect = headerLogo.getBoundingClientRect();
    const startScale = 3.4;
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

    window.setTimeout(() => {
      root.dataset.tesIntro = 'live';
    }, 440);

    try { await dock.finished; }
    catch { /* The view may have been replaced before docking ended. */ }
    await Promise.allSettled([overlayLogoFade.finished, headerLogoFade.finished]);
    root.dataset.tesIntro = 'done';
    headerLogo.classList.add('tes-header-logo-visible');
    headerLogoFade.cancel();
    overlay.remove();
  };

  const initPage = () => {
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
    }
  };

  document.addEventListener('astro:page-load', initPage);
})();
