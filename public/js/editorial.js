(() => {
  const STORAGE_KEY = 'tes-reading-list-v1';
  const readSaved = () => {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(value) ? value.filter(item => item && typeof item.slug === 'string' && typeof item.title === 'string') : [];
    } catch {
      return [];
    }
  };
  const writeSaved = items => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 100)));
      return true;
    } catch {
      return false;
    }
  };
  const isSaved = slug => readSaved().some(item => item.slug === slug);

  const updateSavedCount = () => {
    const count = readSaved().length;
    document.querySelectorAll('[data-saved-count]').forEach(node => {
      node.textContent = String(count);
      node.hidden = count === 0;
    });
    document.querySelectorAll('[data-saved-total]').forEach(node => { node.textContent = String(count); });
    document.querySelectorAll('[data-saved-noun]').forEach(node => { node.textContent = count === 1 ? 'essay' : 'essays'; });
  };

  const updateSaveButtons = () => {
    document.querySelectorAll('[data-save-essay]').forEach(button => {
      const saved = isSaved(button.dataset.slug || '');
      button.setAttribute('aria-pressed', String(saved));
      button.classList.toggle('is-saved', saved);
      button.textContent = saved ? 'Saved ✓' : (button.closest('.reading-actions') ? 'Save for later ＋' : 'Save ＋');
    });
  };

  const renderSavedList = () => {
    const target = document.querySelector('[data-saved-list]');
    if (!target) return;
    const items = readSaved();
    const clearButton = document.querySelector('[data-clear-saved]');
    if (clearButton) clearButton.hidden = items.length === 0;
    target.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state saved-empty';
      const mark = document.createElement('span');
      mark.className = 'empty-state-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.innerHTML = '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 11.5c5.2-2 10.8-1.2 16 2.3v24c-5.2-3.5-10.8-4.3-16-2.3v-24Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M40 11.5c-5.2-2-10.8-1.2-16 2.3v24c5.2-3.5 10.8-4.3 16-2.3v-24Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 18c3.1-.8 6.1-.4 8.8 1.1M12 24c3.1-.8 6.1-.4 8.8 1.1M36 18c-3.1-.8-6.1-.4-8.8 1.1M36 24c-3.1-.8-6.1-.4-8.8 1.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
      const eyebrow = document.createElement('p');
      eyebrow.className = 'eyebrow';
      eyebrow.textContent = 'Nothing saved yet';
      const heading = document.createElement('h3');
      heading.textContent = 'Leave a bookmark for later.';
      const copy = document.createElement('p');
      copy.textContent = 'When an essay catches your attention, use the Save control beside it. It will appear here on this device.';
      const link = document.createElement('a');
      link.className = 'button button-secondary';
      link.href = '/essays';
      link.textContent = 'Explore the collection ↗';
      empty.append(mark, eyebrow, heading, copy, link);
      target.append(empty);
      return;
    }
    const list = document.createElement('div');
    list.className = 'saved-rows';
    list.dataset.savedRows = 'true';
    items.forEach(item => {
      const article = document.createElement('article');
      article.className = 'saved-row';
      article.dataset.savedRow = 'true';
      const body = document.createElement('div');
      body.className = 'saved-row-copy';
      body.dataset.savedRowCopy = 'true';
      const category = document.createElement('p');
      category.className = 'eyebrow';
      category.textContent = item.category || 'Essay';
      const title = document.createElement('h3');
      const link = document.createElement('a');
      link.href = `/essays/${encodeURIComponent(item.slug)}`;
      link.textContent = item.title;
      title.append(link);
      body.append(category, title);
      const actions = document.createElement('div');
      actions.className = 'saved-row-actions';
      actions.dataset.savedRowActions = 'true';
      const open = document.createElement('a');
      open.className = 'text-link';
      open.href = `/essays/${encodeURIComponent(item.slug)}`;
      open.textContent = 'Read essay ↗';
      const remove = document.createElement('button');
      remove.className = 'text-button';
      remove.type = 'button';
      remove.dataset.removeSaved = item.slug;
      remove.textContent = 'Remove';
      actions.append(open, remove);
      article.append(body, actions);
      list.append(article);
    });
    target.append(list);
  };

  document.querySelectorAll('[data-save-essay]').forEach(button => {
    button.addEventListener('click', () => {
      const slug = button.dataset.slug || '';
      if (!slug) return;
      const items = readSaved();
      const index = items.findIndex(item => item.slug === slug);
      if (index >= 0) items.splice(index, 1);
      else items.unshift({
        slug,
        title: button.dataset.title || 'Untitled essay',
        category: button.dataset.category || '',
        url: button.dataset.url || `/essays/${encodeURIComponent(slug)}`,
      });
      if (!writeSaved(items)) {
        button.textContent = 'Storage unavailable';
        return;
      }
      updateSavedCount();
      updateSaveButtons();
      renderSavedList();
    });
  });

  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const remove = event.target.closest('[data-remove-saved]');
    if (!remove) return;
    const slug = remove.dataset.removeSaved;
    writeSaved(readSaved().filter(item => item.slug !== slug));
    updateSavedCount();
    updateSaveButtons();
    renderSavedList();
  });

  const clearSaved = document.querySelector('[data-clear-saved]');
  if (clearSaved) clearSaved.addEventListener('click', () => {
    writeSaved([]);
    updateSavedCount();
    updateSaveButtons();
    renderSavedList();
  });

  document.querySelectorAll('[data-option-search]').forEach(input => {
    const name = input.dataset.optionSearch;
    const select = document.querySelector(`[data-option-select="${name}"]`);
    if (!select) return;
    const options = Array.from(select.options);
    input.addEventListener('input', () => {
      const needle = input.value.trim().toLocaleLowerCase();
      options.forEach((option, index) => {
        if (index === 0 || option.selected) option.hidden = false;
        else option.hidden = Boolean(needle) && !option.textContent.toLocaleLowerCase().includes(needle);
      });
    });
    select.addEventListener('change', () => {
      if (select.selectedIndex > 0) input.value = select.options[select.selectedIndex].textContent;
    });
  });

  document.querySelectorAll('[data-auto-submit]').forEach(control => {
    control.addEventListener('change', () => {
      const form = document.getElementById(control.getAttribute('form')) || control.form;
      if (form) form.requestSubmit();
    });
  });

  document.querySelectorAll('[data-share-essay]').forEach(button => {
    button.addEventListener('click', async () => {
      const url = button.dataset.shareUrl || window.location.href;
      const status = document.querySelector('[data-share-status]');
      const title = document.querySelector('.reading-header h1')?.textContent || document.title;
      try {
        if (navigator.share) await navigator.share({ title, url });
        else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
          if (status) status.textContent = 'Link copied.';
        } else {
          if (status) status.textContent = 'Copy this page address to share it.';
        }
      } catch (error) {
        if (error?.name !== 'AbortError' && status) status.textContent = 'The link could not be shared here. Copy the page address instead.';
      }
    });
  });

  const menu = document.querySelector('.menu-disclosure');
  if (menu) {
    const closeMenu = () => {
      if (menu.open) menu.open = false;
    };

    // Selecting a destination closes the disclosure before the browser navigates.
    menu.addEventListener('click', event => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest('a[href]');
      if (link && menu.contains(link)) closeMenu();
    });

    // A press anywhere outside the disclosure closes it.
    document.addEventListener('click', event => {
      if (menu.open && !menu.contains(event.target)) closeMenu();
    });

    // Escape dismisses the menu and returns focus to its control.
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        closeMenu();
        menu.querySelector('summary')?.focus();
      }
    });

    // Clear stale disclosure state during full-page navigation, Astro navigation,
    // and browser history restoration.
    window.addEventListener('pagehide', closeMenu);
    window.addEventListener('pageshow', closeMenu);
    document.addEventListener('astro:page-load', closeMenu);
  }

  const article = document.querySelector('[data-reading-article]');
  const progress = document.querySelector('[data-reading-progress]');
  if (article && progress) {
    let scheduled = false;
    const updateProgress = () => {
      scheduled = false;
      const start = article.getBoundingClientRect().top + window.scrollY;
      const distance = Math.max(1, article.offsetHeight - window.innerHeight * 0.55);
      const ratio = Math.max(0, Math.min(1, (window.scrollY - start + window.innerHeight * 0.45) / distance));
      progress.value = ratio * 100;
      progress.setAttribute('aria-valuetext', `${Math.round(ratio * 100)}%`);
    };
    const scheduleProgress = () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(updateProgress);
    };
    window.addEventListener('scroll', scheduleProgress, { passive: true });
    window.addEventListener('resize', scheduleProgress, { passive: true });
    updateProgress();
  }

  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEY) {
      updateSavedCount();
      updateSaveButtons();
      renderSavedList();
    }
  });

  updateSavedCount();
  updateSaveButtons();
  renderSavedList();
})();
