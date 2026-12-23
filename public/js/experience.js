(() => {
  if (document.documentElement.dataset.tesPremiumExperienceInstalled === 'true') return;
  document.documentElement.dataset.tesPremiumExperienceInstalled = 'true';
  let lastPageKey = '';
  let activePageController = null;
  let activeObservers = [];

  const initPremiumExperience = () => {
    const pageKey = window.location.pathname + window.location.search;
    if (pageKey === lastPageKey) return;
    lastPageKey = pageKey;
    activePageController?.abort();
    activeObservers.forEach((observer) => observer.disconnect());
    activeObservers = [];
    activePageController = new AbortController();
    const pageSignal = activePageController.signal;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const header = document.querySelector('[data-scroll-header]');
    const sentinel = document.querySelector('[data-header-sentinel]');

    if (header && sentinel) {
      header.classList.remove('is-hidden', 'is-scrolled', 'scrolled');
      const setHeaderState = (scrolled) => header.classList.toggle('scrolled', scrolled);
      if ('IntersectionObserver' in window) {
        const headerObserver = new IntersectionObserver((entries) => {
          for (const entry of entries) setHeaderState(!entry.isIntersecting);
        }, { threshold: 0 });
        activeObservers.push(headerObserver);
        headerObserver.observe(sentinel);
      } else {
        const updateHeader = () => setHeaderState(window.scrollY > 0);
        window.addEventListener('scroll', updateHeader, { passive: true, signal: pageSignal });
        updateHeader();
      }
    }

    // Searchable selects keep their submitted value in a hidden, named field.
    document.querySelectorAll('[data-combobox]').forEach((combobox) => {
      const input = combobox.querySelector('[data-combobox-input]');
      const valueField = combobox.querySelector('[data-combobox-value]');
      const panel = combobox.querySelector('[data-combobox-panel]');
      const options = Array.from(combobox.querySelectorAll('[data-combobox-option]'));
      const empty = combobox.querySelector('[data-combobox-empty]');
      if (!input || !valueField || !panel || combobox.dataset.initialized === 'true') return;
      combobox.dataset.initialized = 'true';

      const allowCustom = combobox.dataset.allowCustom === 'true';
      const normalise = (value) => String(value || '')
        .normalize('NFKD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .toLocaleLowerCase()
        .trim();
      let activeIndex = -1;

      const visibleOptions = () => options.filter((option) => !option.hidden);
      const updateSelection = () => {
        const typed = input.value.trim();
        const typedNormal = normalise(typed);
        const match = options.find((option) =>
          normalise(option.dataset.value) === typedNormal ||
          normalise(option.dataset.label || option.textContent) === typedNormal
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

        options.forEach((option) => {
          option.setAttribute('aria-selected', String(option === match));
        });
      };

      const filterOptions = () => {
        const typed = input.value.trim();
        const currentLabel = options.find((option) =>
          (option.dataset.value || '') === valueField.value
        )?.dataset.label;
        const query = typed && currentLabel && normalise(typed) === normalise(currentLabel) ? '' : normalise(typed);
        let count = 0;
        options.forEach((option) => {
          const label = normalise(option.dataset.label || option.textContent);
          const value = normalise(option.dataset.value);
          const matches = !query || label.includes(query) || value.includes(query);
          option.hidden = !matches;
          option.removeAttribute('data-active');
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
          options.forEach((option) => option.removeAttribute('data-active'));
          input.removeAttribute('aria-activedescendant');
        }
      };

      const setActive = (index) => {
        const items = visibleOptions();
        if (!items.length) return;
        activeIndex = Math.max(0, Math.min(index, items.length - 1));
        items.forEach((option, i) => option.toggleAttribute('data-active', i === activeIndex));
        const active = items[activeIndex];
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
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.focus();
      };

      input.addEventListener('focus', () => setOpen(true));
      input.addEventListener('click', () => setOpen(true));
      input.addEventListener('input', () => {
        updateSelection();
        if (combobox.dataset.open !== 'true') setOpen(true);
        else filterOptions();
      });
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
          const items = visibleOptions();
          if (activeIndex >= 0 && items[activeIndex]) {
            event.preventDefault();
            choose(items[activeIndex]);
          } else if (items.length === 1) {
            event.preventDefault();
            choose(items[0]);
          } else {
            updateSelection();
          }
        } else if (event.key === 'Escape' && combobox.dataset.open === 'true') {
          event.preventDefault();
          setOpen(false);
          input.value = options.find((option) => option.dataset.value === valueField.value)?.dataset.label || (allowCustom ? valueField.value : '');
        }
      });

      options.forEach((option) => {
        option.addEventListener('pointerdown', (event) => event.preventDefault());
        option.addEventListener('click', () => choose(option));
      });

      input.addEventListener('blur', () => {
        window.setTimeout(() => {
          if (!combobox.contains(document.activeElement)) setOpen(false);
        }, 120);
      });

      const form = input.closest('form');
      form?.addEventListener('reset', () => {
        window.requestAnimationFrame(() => {
          input.value = options.find((option) => option.dataset.value === valueField.value)?.dataset.label || (allowCustom ? valueField.value : '');
          input.setCustomValidity('');
          options.forEach((option) => option.setAttribute('aria-selected', String(option.dataset.value === valueField.value)));
          setOpen(false);
        });
      });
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
    }, { signal: pageSignal });

    // Section and card reveals are one-shot and never hide content for reduced-motion users.
    if (!reduceMotion && 'IntersectionObserver' in window) {
      const revealTargets = document.querySelectorAll(
        '[data-reveal], .site-footer, .discovery-group, .browse-layout, .form-page .form-aside, .form-page .form-section, main .prose-block, main .related-section, main .removal-box'
      );
      const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('tes-revealed');
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.15 });
      activeObservers.push(revealObserver);
      revealTargets.forEach((element) => {
        if (element.classList.contains('tes-reveal-pending')) return;
        element.classList.add('tes-reveal-pending');
        revealObserver.observe(element);
      });
    }

    // Counts animate only when their number enters the viewport.
    const counters = document.querySelectorAll('[data-count-up]');
    counters.forEach((node) => {
      const target = Math.max(0, Number(node.dataset.countUp || 0));
      if (reduceMotion || !('IntersectionObserver' in window) || target === 0) {
        node.textContent = String(target);
        return;
      }
      node.textContent = '0';
      let started = false;
      const counterObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || started) return;
          started = true;
          observer.unobserve(node);
          const duration = 700;
          const startTime = performance.now();
          const tick = (now) => {
            const progress = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            node.textContent = String(Math.round(target * eased));
            if (progress < 1) window.requestAnimationFrame(tick);
            else node.textContent = String(target);
          };
          window.requestAnimationFrame(tick);
        });
      }, { threshold: 0.15 });
      activeObservers.push(counterObserver);
      counterObserver.observe(node);
    });

    // Subtle parallax: cap drift at 36px and leave the foreground untouched.
    const hero = document.querySelector('[data-cinematic-hero]');
    const heroMedia = hero?.querySelector('[data-hero-parallax]');
    if (hero && heroMedia && !reduceMotion) {
      let queued = false;
      const updateParallax = () => {
        queued = false;
        const rect = hero.getBoundingClientRect();
        const travelled = Math.max(0, -rect.top);
        const drift = Math.min(36, travelled * 0.35);
        const step = Math.max(0, Math.min(4, Math.round(drift / 9)));
        heroMedia.classList.remove('tes-parallax-1', 'tes-parallax-2', 'tes-parallax-3', 'tes-parallax-4');
        if (step > 0) heroMedia.classList.add(`tes-parallax-${step}`);
      };
      const scheduleParallax = () => {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(updateParallax);
      };
      window.addEventListener('scroll', scheduleParallax, { passive: true, signal: pageSignal });
      window.addEventListener('resize', scheduleParallax, { passive: true, signal: pageSignal });
      updateParallax();
    }

    // Magnetic movement follows the pointer within a 40px halo around primary CTAs.
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (finePointer && !reduceMotion) {
      const magneticButtons = Array.from(document.querySelectorAll('.home-action-primary, .home-invitation-link, .submit-button'));
      const magnetClasses = [
        'tes-magnet-x-neg2', 'tes-magnet-x-neg1', 'tes-magnet-x-pos1', 'tes-magnet-x-pos2',
        'tes-magnet-y-neg2', 'tes-magnet-y-neg1', 'tes-magnet-y-pos1', 'tes-magnet-y-pos2',
      ];
      const resetMagnet = () => magneticButtons.forEach((button) => button.classList.remove(...magnetClasses));
      const quantize = (value) => {
        if (value <= -4.5) return 'neg2';
        if (value <= -1.5) return 'neg1';
        if (value >= 4.5) return 'pos2';
        if (value >= 1.5) return 'pos1';
        return '0';
      };
      document.addEventListener('pointermove', (event) => {
        magneticButtons.forEach((button) => {
          if (button.matches(':disabled')) return;
          const rect = button.getBoundingClientRect();
          const closestX = Math.max(rect.left, Math.min(event.clientX, rect.right));
          const closestY = Math.max(rect.top, Math.min(event.clientY, rect.bottom));
          const distance = Math.hypot(event.clientX - closestX, event.clientY - closestY);
          if (distance > 40) {
            button.classList.remove(...magnetClasses);
            return;
          }
          const x = Math.max(-7, Math.min(7, (event.clientX - (rect.left + rect.width / 2)) * 0.12));
          const y = Math.max(-7, Math.min(7, (event.clientY - (rect.top + rect.height / 2)) * 0.12));
          button.classList.remove(...magnetClasses);
          const xState = quantize(x);
          const yState = quantize(y);
          if (xState !== '0') button.classList.add(`tes-magnet-x-${xState}`);
          if (yState !== '0') button.classList.add(`tes-magnet-y-${yState}`);
        });
      }, { passive: true, signal: pageSignal });
      document.addEventListener('pointerleave', resetMagnet, { signal: pageSignal });
    }

    // Sort dropdown remains native; filtering uses the custom combobox controls above.
    document.querySelectorAll('[data-auto-submit]').forEach((control) => {
      if (control.dataset.autoSubmitBound === 'true') return;
      control.dataset.autoSubmitBound = 'true';
      control.addEventListener('change', () => {
        const form = document.getElementById(control.getAttribute('form')) || control.form;
        if (form) form.requestSubmit();
      });
    });

    // Close an open combobox when the page changes or a suggestion is selected.
    document.addEventListener('astro:before-swap', () => {
      document.querySelectorAll('[data-combobox][data-open="true"]').forEach((combobox) => {
        combobox.dataset.open = 'false';
      });
    }, { once: true, signal: pageSignal });
  };

  document.addEventListener('astro:page-load', initPremiumExperience);
  initPremiumExperience();
})();
