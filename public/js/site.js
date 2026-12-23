(() => {
  if (document.documentElement.dataset.tesSiteHandlersInstalled === 'true') return;
  document.documentElement.dataset.tesSiteHandlersInstalled = 'true';
  let lastSitePageKey = '';
const initSiteInteractions = () => {
  const pageKey = window.location.pathname + window.location.search;
  if (pageKey === lastSitePageKey) return;
  lastSitePageKey = pageKey;
  const essayText = document.querySelector('#essayText');
  const wordCount = document.querySelector('#word-count');
  if (essayText && wordCount) {
    const update = () => { const count = essayText.value.trim() ? essayText.value.trim().split(/\s+/).length : 0; wordCount.textContent = `${count} ${count===1?'word':'words'}`; };
    essayText.addEventListener('input', update); update();
  }

  const attributionType = document.querySelector('#attributionType');
  const attributionValue = document.querySelector('#attributionType-value');
  const attributionWrap = document.querySelector('#attribution-name-wrap');
  const attributionName = document.querySelector('#attributionName');
  if (attributionType && attributionValue && attributionWrap && attributionName) {
    const update = () => { const show = Boolean(attributionValue.value) && attributionValue.value !== 'anonymous'; attributionWrap.hidden = !show; attributionName.required = show; };
    attributionType.addEventListener('change', update); attributionType.addEventListener('input', update); update();
  }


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

  const resultText = (node, message, kind = '') => { if (!node) return; node.textContent = message; node.className = `form-result ${kind}`.trim(); };
  const submissionForm = document.querySelector('#submission-form');
  if (submissionForm) submissionForm.addEventListener('submit', async event => {
    event.preventDefault();
    const result = document.querySelector('#submission-result');
    const button = submissionForm.querySelector('button[type=submit]');
    otherFieldPairs.forEach(updateOtherField);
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
      attributionType?.dispatchEvent(new Event('change', { bubbles: true }));
      const idempotency = submissionForm.querySelector('input[name=\"idempotencyKey\"]');
      if (idempotency) idempotency.value = Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
      resultText(result,`Thank you. Your reference is ${payload.reference}. ${payload.message || ''}`,'success');
      const counter = document.querySelector('#word-count'); if (counter) counter.textContent='0 words';
    } catch (error) { resultText(result,error.message || 'A network error occurred. Please try again.','error'); }
    finally { button.disabled=false; button.textContent='Submit for review'; }
  });

  const removalForm = document.querySelector('#removal-form');
  if (removalForm) removalForm.addEventListener('submit', async event => {
    event.preventDefault(); const result=removalForm.querySelector('.form-result');
    try { const response=await fetch('/api/removal-requests',{method:'POST',body:new FormData(removalForm),headers:{accept:'application/json'}}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Request not sent.'); removalForm.reset(); resultText(result,data.message,'success'); }
    catch(error){resultText(result,error.message,'error');}
  });

  const contactForm = document.querySelector('#contact-form');
  if (contactForm) contactForm.addEventListener('submit', async event => {
    event.preventDefault(); const result=contactForm.querySelector('.form-result');
    try { const response=await fetch('/api/contact',{method:'POST',body:new FormData(contactForm),headers:{accept:'application/json'}}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Message not sent.'); contactForm.reset(); resultText(result,data.message,'success'); }
    catch(error){resultText(result,error.message,'error');}
  });

  document.querySelectorAll('[data-admin-action]').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault(); const action=form.dataset.adminAction; const ref=location.pathname.split('/').pop(); const csrf=document.querySelector('#admin-csrf')?.value||''; const result=document.querySelector('.admin-sidebar .form-result');
    try { const response=await fetch(`/api/admin/submissions/${encodeURIComponent(ref)}/${action}`,{method:'POST',body:new FormData(form),headers:{'x-csrf-token':csrf,accept:'application/json'}}); const data=await response.json(); if(!response.ok)throw new Error(data.error||'Action failed.'); resultText(result,data.message,'success'); if(action==='status'||action==='assign') setTimeout(()=>location.reload(),600); }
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
initSiteInteractions();
})();
