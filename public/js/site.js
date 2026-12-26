(() => {
  if (document.documentElement.dataset.tesSiteHandlersInstalled === 'true') return;
  document.documentElement.dataset.tesSiteHandlersInstalled = 'true';
  let dirtySubmission = false;
  let currentSubmissionUrl = '';
  let pendingNavigation = null;
  let pendingBackNavigation = false;
  let allowConfirmedExit = false;

  const showUnsavedDialog = () => {
    const dialog = document.querySelector('#unsaved-confirm-dialog');
    if (dialog instanceof HTMLDialogElement && !dialog.open) dialog.showModal();
  };

  const initPersistentFormGuards = () => {
    document.addEventListener('input', (event) => {
      if (event.target instanceof Element && event.target.closest('#submission-form')) dirtySubmission = true;
    });
    document.addEventListener('change', (event) => {
      if (event.target instanceof Element && event.target.closest('#submission-form')) dirtySubmission = true;
    });

    window.addEventListener('beforeunload', (event) => {
      if (!dirtySubmission || allowConfirmedExit) return;
      event.preventDefault();
      event.returnValue = '';
    });

    document.addEventListener('click', (event) => {
      if (!dirtySubmission || !(event.target instanceof Element)) return;
      const link = event.target.closest('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (destination.href === window.location.href) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pendingNavigation = destination.href;
      showUnsavedDialog();
    }, true);

    window.addEventListener('popstate', (event) => {
      if (allowConfirmedExit || !dirtySubmission || !currentSubmissionUrl) return;
      const destination = window.location.href;
      event.stopImmediatePropagation();
      history.pushState({ ...(history.state || {}), __tesDirtyGuard: true }, '', currentSubmissionUrl);
      pendingNavigation = destination;
      pendingBackNavigation = true;
      showUnsavedDialog();
    }, true);
  };

  initPersistentFormGuards();

  document.addEventListener('close', (event) => {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement) || dialog.id !== 'unsaved-confirm-dialog') return;
    if (dialog.returnValue === 'leave') {
      dirtySubmission = false;
      allowConfirmedExit = true;
      if (pendingBackNavigation) history.back();
      else if (pendingNavigation) window.location.assign(pendingNavigation);
    }
    pendingNavigation = null;
    pendingBackNavigation = false;
  }, true);

const initSiteInteractions = () => {
  allowConfirmedExit = false;
  currentSubmissionUrl = document.querySelector('#submission-form') ? window.location.href : '';
  const submissionForm = document.querySelector('#submission-form');
  const essayText = document.querySelector('#essayText');
  const wordCount = document.querySelector('#word-count');
  if (essayText && wordCount) {
    const update = () => { const count = essayText.value.trim() ? essayText.value.trim().split(/\s+/).length : 0; wordCount.textContent = `${count} ${count===1?'word':'words'}`; };
    essayText.addEventListener('input', update); update();
  }

  const attributionTypes = Array.from(document.querySelectorAll('input[name="attributionType"]'));
  const attributionWrap = document.querySelector('#attribution-name-wrap');
  const attributionName = document.querySelector('#attributionName');
  const updateCredit = () => {
    if (!attributionTypes.length || !attributionWrap || !attributionName) return;
    const creditByName = attributionTypes.some((radio) => radio.checked && radio.value === 'preferred_name');
    attributionWrap.classList.toggle('is-visible', creditByName);
    attributionWrap.setAttribute('aria-hidden', String(!creditByName));
    attributionName.disabled = !creditByName;
    attributionName.required = creditByName;
    if (!creditByName) {
      attributionName.value = '';
      attributionName.setCustomValidity('');
    }
  };
  attributionTypes.forEach((radio) => radio.addEventListener('change', updateCredit));
  updateCredit();


  const otherFieldPairs = ['university', 'country'];
  const updateOtherField = (name) => {
    const field = document.querySelector('[data-other-field="' + name + '"]');
    const wrap = document.querySelector('#' + name + '-other-wrap');
    const other = document.querySelector('[data-other-value="' + name + '"]');
    if (!field || !wrap || !other) return;
    const show = field.value.trim().toLocaleLowerCase() === 'other';
    wrap.hidden = !show;
    other.required = show;
    if (!show) other.value = '';
  };
  otherFieldPairs.forEach(name => {
    const field = document.querySelector('[data-other-field="' + name + '"]');
    const other = document.querySelector('[data-other-value="' + name + '"]');
    field?.addEventListener('input', () => updateOtherField(name));
    field?.addEventListener('change', () => updateOtherField(name));
    other?.addEventListener('input', () => updateOtherField(name));
    updateOtherField(name);
  });

  document.querySelectorAll('[data-combobox-input][data-auto-submit="true"]').forEach((input) => {
    input.addEventListener('change', () => {
      const formId = input.getAttribute('form');
      const targetForm = formId ? document.getElementById(formId) : input.closest('form');
      if (targetForm instanceof HTMLFormElement) targetForm.requestSubmit();
    });
  });

  const resultText = (node, message, kind = '') => { if (!node) return; node.textContent = message; node.className = `form-result ${kind}`.trim(); };
  const matchingForm = document.querySelector('#matching-form');
  if (matchingForm) matchingForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = matchingForm.querySelector('button[type=submit]');
    const status = document.querySelector('#matching-status');
    const results = document.querySelector('#matching-results');
    if (!matchingForm.reportValidity()) return;
    button.disabled = true; button.textContent = 'Looking for related essays…';
    resultText(status, 'Searching the published collection. Your description is not saved.'); results.replaceChildren();
    try {
      const response = await fetch(matchingForm.action, { method:'POST', body:new FormData(matchingForm), headers:{ accept:'application/json' } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Matching is unavailable. Please try again later.');
      if (!payload.matches?.length) resultText(status, 'No close matches surfaced yet. Try describing your interests in a different way.');
      else {
        resultText(status, `Found ${payload.matches.length} ${payload.matches.length === 1 ? 'essay' : 'essays'} with related themes.`, 'success');
        const template = document.querySelector('#matching-result-template');
        payload.matches.forEach((match) => {
          const article = template?.content.firstElementChild?.cloneNode(true);
          if (!(article instanceof HTMLElement)) return;
          const category = article.querySelector('[data-match-category]');
          const link = article.querySelector('[data-match-link]');
          const excerpt = article.querySelector('[data-match-excerpt]');
          const credit = article.querySelector('[data-match-credit]');
          const themes = article.querySelector('[data-match-themes]');
          if (!category || !link || !excerpt || !credit || !themes) return;
          category.textContent = match.category || 'Essay';
          category.dataset.theme = match.category || 'Other supplement';
          link.href = `/essays/${encodeURIComponent(match.slug)}`;
          link.textContent = match.title;
          excerpt.textContent = match.excerpt || '';
          const relatedThemes = Array.isArray(match.matchedThemes) ? match.matchedThemes : [];
          themes.textContent = relatedThemes.length ? `Related themes: ${relatedThemes.join(' · ')}` : '';
          themes.hidden = relatedThemes.length === 0;
          credit.textContent = `Shared by ${match.attribution || 'Contributor'}`;
          results.append(article);
        });
      }
      // Clear the free-text perspective after its single successful use.
      matchingForm.reset();
    } catch(error) {
      const message = error instanceof TypeError
        ? 'A connection problem interrupted the search. Your description has not been saved; please try again.'
        : (error.message || 'The matching service could not complete that search. Please try again.');
      resultText(status, message, 'error');
    }
    finally {
      window.turnstile?.reset?.();
      button.disabled = false;
      button.textContent = 'Find related essays →';
    }
  });
  document.querySelectorAll('form [maxlength]').forEach((field) => {
    const max = Number(field.getAttribute('maxlength'));
    if (!max || field.dataset.counterReady === 'true') return;
    field.dataset.counterReady = 'true';
    const counter = document.createElement('span');
    counter.className = 'tes-character-count';
    counter.hidden = true;
    counter.setAttribute('aria-live', 'polite');
    counter.textContent = `0/${max}`;
    const combobox = field.closest('[data-combobox]');
    (combobox || field).insertAdjacentElement('afterend', counter);
    const updateCounter = () => {
      if (field.value.length > max) field.value = field.value.slice(0, max);
      const length = field.value.length;
      counter.textContent = `${length}/${max}`;
      counter.hidden = length < Math.ceil(max * .8);
      counter.classList.toggle('is-near-limit', length >= Math.ceil(max * .8));
      counter.classList.toggle('is-at-limit', length >= max);
    };
    field.addEventListener('input', updateCounter);
    updateCounter();
  });
  if (submissionForm) submissionForm.addEventListener('submit', async event => {
    event.preventDefault();
    const result = document.querySelector('#submission-result');
    const button = submissionForm.querySelector('button[type=submit]');
    otherFieldPairs.forEach(updateOtherField);
    submissionForm.querySelectorAll('input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"]), textarea').forEach((field) => {
      if (!field.disabled) field.value = field.value.trim();
    });
    submissionForm.querySelectorAll('[data-combobox]').forEach((combobox) => {
      const submittedValue = combobox.querySelector('[data-combobox-value]');
      if (submittedValue) submittedValue.value = submittedValue.value.trim();
    });
    const meaningful = (value, minCount, minDistinct, maxDominantShare) => {
      const chars = Array.from(value.normalize('NFKC').toLocaleLowerCase().match(/[\p{L}\p{N}]/gu) || []);
      const counts = new Map();
      chars.forEach((char) => counts.set(char, (counts.get(char) || 0) + 1));
      const dominant = chars.length ? Math.max(...counts.values()) / chars.length : 1;
      return chars.length >= minCount && counts.size >= minDistinct && dominant <= maxDominantShare;
    };
    submissionForm.querySelectorAll('[data-meaningful-field]').forEach((field) => {
      if (field.disabled) { field.setCustomValidity(''); return; }
      let valid = true;
      let message = '';
      if (field.dataset.meaningfulField === 'title') {
        valid = meaningful(field.value, 3, 3, .82);
        message = 'Use a meaningful title with at least three different letters or numbers.';
      } else if (field.dataset.meaningfulField === 'name') {
        valid = meaningful(field.value, 2, 2, .85);
        message = 'Enter a display name with at least two different letters or numbers.';
      } else if (field.dataset.meaningfulField === 'essay') {
        valid = field.value.length >= 120 && meaningful(field.value, 60, 8, .45);
        message = 'Paste a genuine essay of at least 120 characters. Emoji-only or repeated-character text is not accepted.';
      }
      field.setCustomValidity(valid ? '' : message);
    });
    const email = submissionForm.querySelector('#contactEmail');
    if (email) {
      const strictEmail = /^[A-Za-z0-9.!#$%&'*+/=?^\`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
      email.setCustomValidity(strictEmail.test(email.value) && email.value.length <= 254 ? '' : 'Enter a valid email address.');
    }
    if (!submissionForm.reportValidity()) return;
    button.disabled = true; button.textContent = 'Sending…';
    try {
      const formData = new FormData(submissionForm);
      otherFieldPairs.forEach(name => {
        const field = submissionForm.querySelector('[data-other-field="' + name + '"]');
        const other = submissionForm.querySelector('[data-other-value="' + name + '"]');
        if (field?.value.trim().toLocaleLowerCase() === 'other') formData.set(name, other?.value.trim() || '');
      });
      // Keep the same idempotency key after an ambiguous network failure; rotate only after confirmed success.
      const response = await fetch(submissionForm.action,{method:'POST',body:formData,headers:{'accept':'application/json'}});
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Your submission could not be sent.');
      submissionForm.reset();
      otherFieldPairs.forEach(updateOtherField);
      attributionTypes.forEach((radio) => radio.dispatchEvent(new Event('change', { bubbles: true })));
      submissionForm.querySelectorAll('[maxlength]').forEach((field) => {
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      dirtySubmission = false;
      const idempotency = submissionForm.querySelector('input[name=\"idempotencyKey\"]');
      if (idempotency) idempotency.value = Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
      resultText(result,`Thank you. Your reference is ${payload.reference}. ${payload.message || ''}`,'success');
      const counter = document.querySelector('#word-count'); if (counter) counter.textContent='0 words';
    } catch (error) {
      const message = error instanceof TypeError
        ? 'A connection problem interrupted the submission. Your essay is still in this form; check your connection and try again.'
        : (error.message || 'The submission could not be completed. Your writing is still here; please try again.');
      resultText(result, message, 'error');
    }
    finally {
      window.turnstile?.reset?.();
      button.disabled = false;
      button.textContent = 'Submit for review';
    }
  });

  const removalForm = document.querySelector('#removal-form');
  if (removalForm) removalForm.addEventListener('submit', async event => {
    event.preventDefault(); const result=removalForm.querySelector('.form-result');
    removalForm.querySelectorAll('input:not([type="checkbox"]):not([type="hidden"]), textarea').forEach((field) => { field.value = field.value.trim(); });
    if (!removalForm.reportValidity()) return;
    try { const response=await fetch('/api/removal-requests',{method:'POST',body:new FormData(removalForm),headers:{accept:'application/json'}}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Request not sent.'); removalForm.reset(); resultText(result,data.message,'success'); }
    catch(error){
      resultText(result, error instanceof TypeError ? 'A connection problem interrupted the request. Your message is still in this form; please try again.' : (error.message || 'The request could not be sent. Please try again.'), 'error');
    }
    finally { window.turnstile?.reset?.(); }
  });

  const contactForm = document.querySelector('#contact-form');
  if (contactForm) contactForm.addEventListener('submit', async event => {
    event.preventDefault(); const result=contactForm.querySelector('.form-result');
    contactForm.querySelectorAll('input:not([type="checkbox"]):not([type="hidden"]), textarea').forEach((field) => { field.value = field.value.trim(); });
    if (!contactForm.reportValidity()) return;
    try { const response=await fetch('/api/contact',{method:'POST',body:new FormData(contactForm),headers:{accept:'application/json'}}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Message not sent.'); contactForm.reset(); resultText(result,data.message,'success'); }
    catch(error){
      resultText(result, error instanceof TypeError ? 'A connection problem interrupted the message. It is still in this form; please try again.' : (error.message || 'The message could not be sent. Please try again.'), 'error');
    }
    finally { window.turnstile?.reset?.(); }
  });

  document.querySelectorAll('[data-admin-action]').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault(); const action=form.dataset.adminAction; const ref=location.pathname.split('/').pop(); const csrf=document.querySelector('#admin-csrf')?.value||''; const result=document.querySelector('.admin-sidebar .form-result');
    try { const response=await fetch(`/api/admin/submissions/${encodeURIComponent(ref)}/${action}`,{method:'POST',body:new FormData(form),headers:{'x-csrf-token':csrf,accept:'application/json'}}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Action failed.'); resultText(result,data.message,'success'); if(action==='status'||action==='assign'||action==='matching-tags') setTimeout(()=>location.reload(),600); }
    catch(error){resultText(result,error.message,'error');}
  }));
  const teamCreate = document.querySelector('#team-create-form');
  if (teamCreate) teamCreate.addEventListener('submit', async event => {
    event.preventDefault(); const csrf=document.querySelector('#admin-csrf')?.value||''; const result=document.querySelector('.admin-panel .form-result');
    try {const response=await fetch('/api/admin/team',{method:'POST',body:new FormData(teamCreate),headers:{'x-csrf-token':csrf,accept:'application/json'}});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not create account.');teamCreate.reset();resultText(result,data.message,'success');setTimeout(()=>location.reload(),650);}
    catch(error){resultText(result,error.message,'error');}
  });
  document.querySelectorAll('.team-update-form').forEach(form=>form.addEventListener('submit',async event=>{
    event.preventDefault();const csrf=document.querySelector('#admin-csrf')?.value||'';const result=document.querySelector('.admin-shell .form-result');
    try{const response=await fetch(`/api/admin/team/${encodeURIComponent(form.dataset.userId)}`,{method:'POST',body:new FormData(form),headers:{'x-csrf-token':csrf,accept:'application/json'}});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not update account.');resultText(result,data.message,'success');setTimeout(()=>location.reload(),600);}
    catch(error){resultText(result,error.message,'error');}
  }));
  document.querySelectorAll('.removal-update-form').forEach(form=>form.addEventListener('submit',async event=>{
    event.preventDefault();const csrf=document.querySelector('#admin-csrf')?.value||'';const result=document.querySelector('.admin-shell .form-result');
    try{const response=await fetch(`/api/admin/removals/${encodeURIComponent(form.dataset.requestId)}`,{method:'POST',body:new FormData(form),headers:{'x-csrf-token':csrf,accept:'application/json'}});const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not update request.');resultText(result,data.message,'success');setTimeout(()=>location.reload(),600);}
    catch(error){resultText(result,error.message,'error');}
  }));

  const guardianForm = document.querySelector('.guardian-verify-form');
  if (guardianForm) guardianForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!confirm('Record that the additional permission check has been completed?')) return;
    const csrf=document.querySelector('#admin-csrf')?.value||'';
    const result=document.querySelector('.admin-sidebar .form-result');
    const ref=location.pathname.split('/').pop();
    try {
      const response=await fetch(`/api/admin/submissions/${encodeURIComponent(ref)}/guardian-verify`,{method:'POST',body:new FormData(guardianForm),headers:{'x-csrf-token':csrf,accept:'application/json'}});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'Verification could not be recorded.');
      resultText(result,data.message,'success');
      setTimeout(()=>location.reload(),650);
    } catch(error) { resultText(result,error.message,'error'); }
  });

  const retryMatchingButton=document.querySelector('[data-retry-matching]');
  if(retryMatchingButton) retryMatchingButton.addEventListener('click',async()=>{
    const ref=location.pathname.split('/').pop(); const csrf=document.querySelector('#admin-csrf')?.value||'';
    const result=document.querySelector('.admin-sidebar .form-result'); retryMatchingButton.disabled=true;
    try {
      const response=await fetch(`/api/admin/submissions/${encodeURIComponent(ref)}/matching-retry`,{method:'POST',headers:{'x-csrf-token':csrf,accept:'application/json'}});
      const data=await response.json(); if(!response.ok)throw new Error(data.error||'Could not queue indexing retry.');
      resultText(result,data.message,'success'); setTimeout(()=>location.reload(),650);
    } catch(error) { resultText(result,error.message||'Could not queue indexing retry.','error'); retryMatchingButton.disabled=false; }
  });
  const actionButton = document.querySelector('[data-publish],[data-unpublish]');
  if (actionButton) actionButton.addEventListener('click', async () => {
    const action=actionButton.hasAttribute('data-publish')?'publish':'unpublish';
    if(!confirm(action==='publish'?'Publish this essay to the public website?':'Remove this essay from public view?'))return;
    const ref=location.pathname.split('/').pop(); const csrf=document.querySelector('#admin-csrf')?.value||''; const result=document.querySelector('.admin-sidebar .form-result');
    actionButton.disabled=true;
    try {const response=await fetch(`/api/admin/submissions/${encodeURIComponent(ref)}/${action}`,{method:'POST',headers:{'x-csrf-token':csrf,accept:'application/json'}});const data=await response.json();if(!response.ok)throw new Error(data.error||'Action failed.');resultText(result,data.message,'success');setTimeout(()=>location.reload(),650);}
    catch(error){resultText(result,error.message,'error');actionButton.disabled=false;}
  });
};

document.addEventListener('astro:page-load', initSiteInteractions);
})();
