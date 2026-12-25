import { randomBytes, createHash } from 'node:crypto';
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listPublishedEssays, getPublishedEssay, getFilterOptions, isoNow, createStaffUser } from './db.mjs';
import { hashPassword, verifyPassword, encryptPrivate, decryptPrivate, encryptBytes, decryptBytes, privateEmailHash, sha256, randomToken, newId, setCookie, clearCookie, slugify, secureEqual } from './security.mjs';
import { escapeHtml, jsonResponse, htmlResponse, redirect, readCookieHeader, readRequestBody, requireMeaningfulText, safeText, uploadByteLimit } from './utils.mjs';
import { renderHome, renderBrowse, renderEssay, renderContribute, renderInfoPage, renderAdminLogin, renderAdminDashboard, renderSubmissionDetail, renderAdminTeam, renderAdminRemovals, renderAdminAudit, renderAdminMessages, renderAdminEmail } from './render.mjs';

const PUBLIC_ROOT = resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const BRAND_ROOT = resolve(fileURLToPath(new URL('./assets/brand/', import.meta.url)));
const CONSENT_VERSION = 'tes-contributor-permission-v1';
const CONSENT_TEXT = 'I confirm that this is my work or that I have authority to share it. I retain copyright and grant The Essay Shelf non-exclusive permission to display the essay publicly if it is approved. TES may make formatting changes; substantive edits require my approval. I may request removal.';
const STATUSES = new Set(['initial_screening','under_review','needs_information','approved','declined','scheduled','withdrawn','removal_requested']);
const TRANSITIONS = {
  submitted: new Set(['initial_screening','under_review','needs_information','declined','withdrawn']),
  initial_screening: new Set(['under_review','needs_information','approved','declined','withdrawn']),
  under_review: new Set(['needs_information','approved','declined','withdrawn']),
  needs_information: new Set(['under_review','approved','declined','withdrawn']),
  approved: new Set(['scheduled','withdrawn']),
  scheduled: new Set(['approved','withdrawn']),
  declined: new Set(['under_review','withdrawn']),
  published: new Set(['removal_requested','withdrawn']),
  removal_requested: new Set(['published','withdrawn'])
};

function expectedOrigin(request, env) {
  const configured = env.PUBLIC_BASE_URL;
  if (configured) return new URL(configured).origin;
  return new URL(request.url).origin;
}
function isSameOrigin(request, env) {
  const origin = request.headers.get('origin');
  // Browser-originating mutations must carry an exact Origin match. Missing and
  // opaque ('null') origins are rejected rather than treated as same-origin.
  return Boolean(origin && origin === expectedOrigin(request, env));
}
function errorPage(message, status = 400) {
  return htmlResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${status} · The Essay Shelf</title><link rel="stylesheet" href="/css/site.css"></head><body class="error-page"><main class="error-page__content"><p class="eyebrow">${status}</p><h1>We couldn't complete that request.</h1><p>${escapeHtml(message)}</p><p><a href="/">Return to The Essay Shelf</a></p></main></body></html>`, status, { 'cache-control':'no-store' });
}
function requireConfig(env) {
  if (!env.DATA_ENCRYPTION_KEY || !env.EMAIL_HASH_KEY) throw new Error('Run npm run setup to initialize local secrets.');
}
function setNoStore(headers = {}) { return { 'cache-control':'no-store', ...headers }; }
function cookieOptions(env) { return { secure: env.NODE_ENV === 'production', httpOnly:true, sameSite:'Lax', maxAge:60*60*12, path:'/' }; }

function rateLimit(db, subjectHash, action, max, windowMinutes) {
  const now = Date.now();
  const cutoff = new Date(now - windowMinutes * 60_000).toISOString();
  db.prepare('DELETE FROM rate_limit_events WHERE created_at < ?').run(cutoff);
  const count = db.prepare('SELECT COUNT(*) AS n FROM rate_limit_events WHERE subject_hash=? AND action=? AND created_at>=?').get(subjectHash, action, cutoff).n;
  if (count >= max) return false;
  db.prepare('INSERT INTO rate_limit_events (id,subject_hash,action,created_at) VALUES (?,?,?,?)').run(newId(), subjectHash, action, isoNow());
  return true;
}

function getClientHash(request, env) {
  const forwarded = env.TRUST_CLOUDFLARE === 'true' ? (request.headers.get('cf-connecting-ip') || 'proxy-unknown') : (request.headers.get('x-real-ip') || 'local');
  return createHash('sha256').update(`${env.EMAIL_HASH_KEY || 'local-rate-key'}:${forwarded}`).digest('hex');
}

async function verifyTurnstile(token, request, env, expectedAction = 'tes_contribute') {
  if (env.NODE_ENV !== 'production' && env.DEV_BYPASS_TURNSTILE === 'true') return true;
  if (!token || !env.TURNSTILE_SECRET_KEY) return false;
  try {
    const body = new URLSearchParams({ secret:env.TURNSTILE_SECRET_KEY, response:token });
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method:'POST', body, signal:AbortSignal.timeout(5000) });
    if (!response.ok) return false;
    const result = await response.json();
    return result.success === true
      && result.hostname === new URL(request.url).hostname
      && result.action === expectedAction;
  } catch { return false; }
}

function validateEmail(email) {
  if (typeof email !== 'string' || email.length > 254 || email.length < 6) return false;
  const at = email.lastIndexOf('@');
  if (at < 1 || at > 64 || at !== email.indexOf('@')) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^`{|}~-]+$/.test(local)) return false;
  if (domain.length > 253 || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) return false;
  const labels = domain.split('.');
  return labels.every((label) => label.length > 0 && label.length <= 63
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label))
    && /^[A-Za-z]{2,63}$/.test(labels.at(-1));
}

function createReference() { return `TES-${randomBytes(4).toString('hex').toUpperCase()}`; }

async function saveUpload(file, submissionId, config) {
  if (!file || typeof file.arrayBuffer !== 'function' || file.size === 0) return null;
  const maxBytes = uploadByteLimit(config.env);
  if (file.size > maxBytes) { const limit = maxBytes >= 1024*1024 ? `${(maxBytes/1024/1024).toFixed(1)} MB` : `${maxBytes} bytes`; throw Object.assign(new Error(`The document must be ${limit} or smaller.`), { status:413 }); }
  const bytes = Buffer.from(await file.arrayBuffer());
  const name = String(file.name || 'document').replace(/[\\/\0-\x1f]/g, '_').slice(0,120);
  let mime;
  const extension = extname(name).toLowerCase();
  if (file.type === 'application/pdf' && extension === '.pdf' && bytes.subarray(0,5).toString() === '%PDF-') mime = 'application/pdf';
  else if (file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' && extension === '.docx' && bytes.subarray(0,4).equals(Buffer.from([0x50,0x4b,0x03,0x04]))) mime = file.type;
  else throw Object.assign(new Error('Only valid PDF and DOCX files are accepted.'), { status:400 });
  const key = `${submissionId}/${randomToken(24)}.tesenc`;
  const target = resolve(config.quarantineDir, key);
  await mkdir(resolve(target, '..'), { recursive:true });
  const encrypted = encryptBytes(bytes, config.env);
  await writeFile(target, encrypted, { flag:'wx', mode:0o600 });
  return { key, name, mime, size:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex') };
}

async function parseFormData(request) {
  const contentType = (request.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
  if (!['multipart/form-data','application/x-www-form-urlencoded'].includes(contentType)) {
    throw Object.assign(new Error('This endpoint expects form data.'), { status:415 });
  }
  const bytes = await readRequestBody(request, 160 * 1024);
  try {
    const replay = new Request(request.url, { method: 'POST', headers: request.headers, body: bytes });
    return await replay.formData();
  } catch {
    throw Object.assign(new Error('The submitted form could not be read. Please refresh and try again.'), { status:400 });
  }
}

function sessionForRequest(db, request) {
  const token = readCookieHeader(request.headers, 'tes_session');
  if (!token) return null;
  const session = db.prepare(`SELECT s.id AS session_id,s.csrf_token,s.expires_at,u.id,u.email,u.display_name,u.role,u.is_active
    FROM staff_sessions s JOIN staff_users u ON u.id=s.staff_user_id WHERE s.token_hash=?`).get(sha256(token));
  if (!session || !session.is_active || session.expires_at <= isoNow()) {
    if (session) db.prepare('DELETE FROM staff_sessions WHERE id=?').run(session.session_id);
    return null;
  }
  db.prepare('UPDATE staff_sessions SET last_seen_at=? WHERE id=?').run(isoNow(), session.session_id);
  return session;
}

function csrfValid(request, session) {
  return Boolean(session && secureEqual(request.headers.get('x-csrf-token') || '', session.csrf_token));
}
function assertMutation(request, env, session = null) {
  if (!isSameOrigin(request, env)) throw Object.assign(new Error('Cross-origin request rejected.'), { status:403 });
  if (session && !csrfValid(request, session)) throw Object.assign(new Error('The security token expired. Refresh the page and try again.'), { status:403 });
}
function audit(db, staffId, action, entityType, entityId, metadata = {}) {
  db.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(newId(), staffId || null, action, entityType, entityId || null, JSON.stringify(metadata), isoNow());
}

function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}
function roleCan(role, capability) {
  const map = {
    reviewer: new Set(['submission:read','note:create']),
    editor: new Set(['submission:read','note:create','status:update','essay:publish','essay:unpublish']),
    administrator: new Set(['submission:read','note:create','status:update','essay:publish','essay:unpublish','team:manage','audit:read','guardian:verify'])
  };
  return map[role]?.has(capability) === true;
}
function requireCapability(session, capability) {
  if (!session || !roleCan(session.role, capability)) throw Object.assign(new Error('You do not have permission to perform this action.'), { status:403 });
}

async function handleSubmission(request, db, config) {
  if (!isSameOrigin(request, config.env)) return jsonResponse({ error:'Cross-origin submission rejected.' },403);
  if (!rateLimit(db, getClientHash(request, config.env), 'submission', 3, 60)) return jsonResponse({ error:'Too many submissions from this connection. Please try again later.' },429);
  const form = await parseFormData(request);
  if (String(form.get('website') || '').trim()) return jsonResponse({ ok:true, reference:'TES-RECEIVED' },202);
  const contactEmail = safeText(form.get('contactEmail'),254,'Email address');
  if (!validateEmail(contactEmail)) throw Object.assign(new Error('Enter a valid email address.'), { status:400 });
  const title = requireMeaningfulText(safeText(form.get('title'),150,'Essay title',{min:3}),'Essay title',{minLettersOrNumbers:3,minDistinct:3,maxDominantShare:0.82});
  const category = safeText(form.get('category'),80,'Category',{min:3});
  const allowedCategories = new Set(['Personal statement','Community and identity','Academic interest','Challenge and growth','Why this university','Extracurricular experience','Other supplement']);
  if (!allowedCategories.has(category)) throw Object.assign(new Error('Choose one of the listed essay categories.'),{status:400});
  const essayText = requireMeaningfulText(safeText(form.get('essayText'),30000,'Essay text',{min:120}),'Essay text',{minLettersOrNumbers:60,minDistinct:8,maxDominantShare:0.45});
  const university = safeText(form.get('university'),140,'University',{optional:true});
  const country = safeText(form.get('country'),90,'Country',{optional:true});
  const applicationPrompt = safeText(form.get('applicationPrompt'),600,'Prompt',{optional:true});
  const contributorNote = safeText(form.get('contributorNote'),500,'Contributor note',{optional:true});
  const yearRaw = String(form.get('applicationYear') || '').trim();
  const applicationYear = yearRaw ? Number(yearRaw) : null;
  if (applicationYear !== null && (!Number.isInteger(applicationYear) || applicationYear < 2000 || applicationYear > 2100)) throw Object.assign(new Error('Enter a valid application year.'), { status:400 });
  const attributionType = String(form.get('attributionType') || '');
  if (!['full_name','first_name','preferred_name','anonymous'].includes(attributionType)) throw Object.assign(new Error('Choose an attribution option.'), { status:400 });
  let attributionName = attributionType === 'anonymous' ? null : requireMeaningfulText(safeText(form.get('attributionName'),80,'Display name',{min:2}),'Display name',{minLettersOrNumbers:2,minDistinct:2,maxDominantShare:0.85});
  if (attributionType === 'first_name' && attributionName) attributionName = attributionName.split(/\s+/)[0];
  if (form.get('consent') !== 'yes' || form.get('thirdPartyCheck') !== 'yes') throw Object.assign(new Error('Please confirm the permission and privacy statements.'), { status:400 });
  if (String(form.get('consentVersion') || '') !== CONSENT_VERSION) throw Object.assign(new Error('Please refresh the page and read the current permission statement.'), { status:400 });
  const ageGroup = String(form.get('ageGroup') || '');
  if (!['adult','minor'].includes(ageGroup)) throw Object.assign(new Error('Choose an age confirmation.'), { status:400 });
  const turnstileToken = String(form.get('cf-turnstile-response') || '');
  if (!await verifyTurnstile(turnstileToken, request, config.env, 'tes_contribute')) throw Object.assign(new Error('Spam verification failed. Refresh the page and try again.'), { status:403 });
  const idempotencyKey = safeText(form.get('idempotencyKey'),100,'Submission key',{min:24});
  const existing = db.prepare('SELECT response_json FROM idempotency_records WHERE key=?').get(idempotencyKey);
  if (existing) return jsonResponse(JSON.parse(existing.response_json),200);
  const submissionId = newId();
  const reference = createReference();
  let uploaded = null;
  const file = form.get('originalFile');
  if (file && typeof file.arrayBuffer === 'function' && file.size > 0) uploaded = await saveUpload(file, submissionId, config);
  const now = isoNow();
  const emailHash = privateEmailHash(contactEmail, config.env);
  const emailEncrypted = encryptPrivate(contactEmail, config.env);
  const consentAt = now;
  const guardianStatus = ageGroup === 'minor' ? 'pending' : 'not_required';
  const response = { ok:true, reference, message:'Your essay has been received for editorial review. This does not mean it has been approved or published.' };
  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(`INSERT INTO submissions (id,reference_code,status,title,category,essay_text,university,country,application_year,application_prompt,contributor_note,attribution_type,attribution_name,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,guardian_consent_status,idempotency_key,created_at,updated_at)
      VALUES (?,?, 'submitted',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(submissionId,reference,encryptPrivate(title,config.env),category,encryptPrivate(essayText,config.env),university?encryptPrivate(university,config.env):null,country?encryptPrivate(country,config.env):null,applicationYear,applicationPrompt?encryptPrivate(applicationPrompt,config.env):null,contributorNote?encryptPrivate(contributorNote,config.env):null,attributionType,attributionName?encryptPrivate(attributionName,config.env):null,emailEncrypted,emailHash,CONSENT_VERSION,CONSENT_TEXT,consentAt,guardianStatus,idempotencyKey,now,now);
    if (uploaded) db.prepare(`INSERT INTO uploads (id,submission_id,storage_key,original_name,detected_type,size_bytes,sha256,scan_status,created_at) VALUES (?,?,?,?,?,?,?,'pending_scan',?)`)
      .run(newId(),submissionId,uploaded.key,uploaded.name,uploaded.mime,uploaded.size,uploaded.sha256,now);
    db.prepare(`INSERT INTO email_outbox (id,submission_id,recipient_enc,template_key,payload_json,status,created_at,updated_at) VALUES (?,?,?,'submission_received',?,'queued',?,?)`)
      .run(newId(),submissionId,emailEncrypted,encryptPrivate(JSON.stringify({ reference, title }),config.env),now,now);
    db.prepare('INSERT INTO idempotency_records (key,response_json,created_at) VALUES (?,?,?)').run(idempotencyKey,JSON.stringify(response),now);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    if (uploaded) { try { await (await import('node:fs/promises')).unlink(resolve(config.quarantineDir,uploaded.key)); } catch {} }
    if (String(error.message).includes('UNIQUE constraint failed: submissions.idempotency_key')) {
      const duplicate = db.prepare('SELECT response_json FROM idempotency_records WHERE key=?').get(idempotencyKey);
      if (duplicate) return jsonResponse(JSON.parse(duplicate.response_json),200);
    }
    throw error;
  }
  return jsonResponse(response,201);
}

async function login(request, db, config) {
  if (!isSameOrigin(request, config.env)) return redirect('/admin/login?error=origin');
  const form = await parseFormData(request);
  const cookieToken = readCookieHeader(request.headers,'tes_login_csrf');
  const submittedToken = String(form.get('csrf') || '');
  if (!cookieToken || !secureEqual(cookieToken,submittedToken)) return redirect('/admin/login?error=expired');
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!rateLimit(db, createHash('sha256').update(`${config.env.EMAIL_HASH_KEY || 'local'}:${email}:${getClientHash(request,config.env)}`).digest('hex'),'admin-login',8,15)) return redirect('/admin/login?error=blocked');
  const user = db.prepare('SELECT * FROM staff_users WHERE email=? AND is_active=1').get(email);
  const valid = user ? verifyPassword(password,user.password_salt,user.password_hash) : verifyPassword(password,'0'.repeat(32),'0'.repeat(128));
  if (!user || !valid) return redirect('/admin/login?error=invalid');
  const token = randomToken(32);
  const csrf = randomToken(24);
  const now = isoNow();
  const expires = new Date(Date.now()+12*60*60*1000).toISOString();
  transaction(db,()=>{
    db.prepare('INSERT INTO staff_sessions (id,staff_user_id,token_hash,csrf_token,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?,?)')
      .run(newId(),user.id,sha256(token),csrf,expires,now,now);
    audit(db,user.id,'staff.login','staff_user',user.id);
  });
  return redirect('/admin',303,{ 'set-cookie':setCookie('tes_session',token,cookieOptions(config.env)) });
}

export function createApp({ db, env = process.env, privateDir = './var/private', quarantineDir = './var/quarantine' }) {
  const config = { db, env, privateDir:resolve(privateDir), quarantineDir:resolve(quarantineDir) };
  return async function app(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();
    try {
      if (method === 'GET' && path === '/healthz') return jsonResponse({ ok:true, service:'the-essay-shelf', status:'local' },200,{ 'cache-control':'no-store' });
      if (method === 'GET' && path === '/robots.txt') return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api\nSitemap: ${(env.PUBLIC_BASE_URL || new URL(request.url).origin)}/sitemap.xml\n`,{headers:{'content-type':'text/plain; charset=utf-8','cache-control':'public,max-age=3600'}});
      if (method === 'GET' && path === '/sitemap.xml') {
        const rows = db.prepare("SELECT slug,published_at FROM published_essays WHERE visibility='published' ORDER BY published_at DESC").all();
        const base = env.PUBLIC_BASE_URL || new URL(request.url).origin;
        const urls = [`<url><loc>${base}/</loc></url>`,`<url><loc>${base}/essays</loc></url>`,...rows.map(r=>`<url><loc>${base}/essays/${encodeURIComponent(r.slug)}</loc><lastmod>${new Date(r.published_at).toISOString().slice(0,10)}</lastmod></url>`),...['about','guidelines','privacy','copyright','contact'].map(k=>`<url><loc>${base}/${k}</loc></url>`)].join('');
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,{headers:{'content-type':'application/xml; charset=utf-8','cache-control':'public,max-age=3600'}});
      }
      if (method === 'GET' && path.startsWith('/brand/')) { const extension=extname(path).toLowerCase(); const types={'.png':'image/png','.webp':'image/webp'}; return types[extension] ? serveStatic(path,types[extension]) : errorPage('Not found.',404); }
      if (method === 'GET' && path === '/css/site.css') return serveStatic('/css/site.css','text/css; charset=utf-8');
      if (method === 'GET' && path === '/js/site.js') return serveStatic('/js/site.js','text/javascript; charset=utf-8');
      if (method === 'GET' && path === '/') {
        const items = listPublishedEssays(db,{page:1,pageSize:3}).rows;
        return htmlResponse(renderHome(items,{baseUrl:env.PUBLIC_BASE_URL||''}),200,{ 'cache-control':'public,max-age=60' });
      }
      if (method === 'GET' && path === '/essays') {
        const query = { q:(url.searchParams.get('q')||'').slice(0,100),category:(url.searchParams.get('category')||'').slice(0,80),university:(url.searchParams.get('university')||'').slice(0,140),country:(url.searchParams.get('country')||'').slice(0,90),year:(url.searchParams.get('year')||'').slice(0,4),page:Number(url.searchParams.get('page')||1) };
        const results = listPublishedEssays(db,{...query,pageSize:9});
        return htmlResponse(renderBrowse({results,filters:getFilterOptions(db),query,baseUrl:env.PUBLIC_BASE_URL||''}),200,{ 'cache-control':'public,max-age=30' });
      }
      if (method === 'GET' && path.startsWith('/essays/')) {
        const slug = path.slice('/essays/'.length);
        const essay = getPublishedEssay(db,slug);
        if (!essay) return errorPage('That essay is not available.',404);
        const related = listPublishedEssays(db,{category:essay.category,pageSize:4}).rows.filter(x=>x.id!==essay.id).slice(0,3);
        const turnstileSiteKey = env.TURNSTILE_SITE_KEY || '';
        const turnstileEnabled = Boolean(turnstileSiteKey && env.TURNSTILE_SECRET_KEY);
        return htmlResponse(renderEssay(essay,related,{baseUrl:env.PUBLIC_BASE_URL||'',turnstileSiteKey,turnstileEnabled}),200,{ 'cache-control':'no-store' });
      }
      if (method === 'GET' && path === '/contribute') {
        return htmlResponse(renderContribute({
          idempotencyKey:randomToken(24), turnstileSiteKey:env.TURNSTILE_SITE_KEY||'',
          submissionEnabled:Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY), baseUrl:env.PUBLIC_BASE_URL||''
        }),200,{ 'cache-control':'no-store' });
      }
      if (method === 'POST' && path === '/api/submissions') return await handleSubmission(request,db,config);
      if (method === 'POST' && path === '/api/contact') {
        if (!isSameOrigin(request,env)) return jsonResponse({error:'Cross-origin request rejected.'},403);
        const form = await parseFormData(request);
        if (String(form.get('website') || '').trim()) return jsonResponse({ok:true},202);
        const email = safeText(form.get('email'),254,'Email address');
        const message = safeText(form.get('message'),3000,'Message',{min:10});
        if (!validateEmail(email)) throw Object.assign(new Error('Enter a valid email address.'),{status:400});
        if (!rateLimit(db,getClientHash(request,env),'contact',5,60)) return jsonResponse({error:'Too many messages. Try again later.'},429);
        if (!await verifyTurnstile(String(form.get('cf-turnstile-response') || ''),request,env,'tes_contact')) throw Object.assign(new Error('Please complete the spam check before sending your message.'),{status:403});
        db.prepare("INSERT INTO contact_messages (id,sender_email_enc,message,status,created_at,updated_at) VALUES (?,?,?,'received',?,?)")
          .run(newId(),encryptPrivate(email,env),encryptPrivate(message,env),isoNow(),isoNow());
        return jsonResponse({ok:true,message:'Your message has been received. The TES team will review it.'},201);
      }
      if (method === 'POST' && path === '/api/removal-requests') {
        if (!isSameOrigin(request,env)) return jsonResponse({error:'Cross-origin request rejected.'},403);
        const form = await parseFormData(request);
        if (String(form.get('website') || '').trim()) return jsonResponse({ok:true},202);
        const email = safeText(form.get('email'),254,'Email address');
        const message = safeText(form.get('message'),3000,'Message',{min:10});
        if (!validateEmail(email)) throw Object.assign(new Error('Enter a valid email address.'),{status:400});
        if (!rateLimit(db,getClientHash(request,env),'removal',5,60)) return jsonResponse({error:'Too many requests. Try again later.'},429);
        if (!await verifyTurnstile(String(form.get('cf-turnstile-response') || ''),request,env,'tes_removal')) throw Object.assign(new Error('Please complete the spam check before sending your request.'),{status:403});
        const slug = safeText(form.get('slug'),100,'Essay slug',{optional:true});
        const essay = slug ? db.prepare("SELECT id,submission_id FROM published_essays WHERE slug=? AND visibility='published'").get(slug) : null;
        db.prepare(`INSERT INTO removal_requests (id,submission_id,essay_id,requester_email_enc,message,status,created_at,updated_at) VALUES (?,?,?,?,?,'received',?,?)`)
          .run(newId(),essay?.submission_id||null,essay?.id||null,encryptPrivate(email,env),encryptPrivate(message,env),isoNow(),isoNow());
        return jsonResponse({ok:true,message:'Your request has been recorded.'},201);
      }
      if (method === 'GET' && path === '/admin/login') {
        const csrf = randomToken(24);
        const errorKey = url.searchParams.get('error');
        const errors = {invalid:'The email or password was not recognized.',expired:'Your sign-in page expired. Please try again.',blocked:'Too many sign-in attempts. Try again later.',origin:'Sign-in request rejected.'};
        return htmlResponse(renderAdminLogin({csrf,error:errors[errorKey]||''}),200,{ 'set-cookie':setCookie('tes_login_csrf',csrf,{httpOnly:true,secure:env.NODE_ENV==='production',sameSite:'Lax',maxAge:900,path:'/'}), 'cache-control':'no-store' });
      }
      if (method === 'POST' && path === '/api/admin/login') return await login(request,db,config);
      const session = sessionForRequest(db,request);
      if (method === 'GET' && path === '/admin') {
        if (!session) return redirect('/admin/login');
        requireCapability(session,'submission:read');
        const submissions = db.prepare('SELECT id,reference_code,title,category,status,attribution_type,created_at FROM submissions ORDER BY created_at DESC LIMIT 100').all().map(row=>({...row,title:decryptPrivate(row.title,env)}));
        const stats = {
          open:db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status IN ('submitted','initial_screening','under_review','needs_information')").get().n,
          approved:db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE status IN ('approved','scheduled')").get().n,
          published:db.prepare("SELECT COUNT(*) AS n FROM published_essays WHERE visibility='published'").get().n,
          removals:db.prepare("SELECT COUNT(*) AS n FROM removal_requests WHERE status IN ('received','reviewing')").get().n
        };
        return htmlResponse(renderAdminDashboard({user:session,submissions,stats,csrf:session.csrf_token}),200,{ 'cache-control':'no-store' });
      }
      if (method === 'GET' && path.startsWith('/admin/submissions/')) {
        if (!session) return redirect('/admin/login');
        requireCapability(session,'submission:read');
        const ref = path.slice('/admin/submissions/'.length);
        const row = db.prepare('SELECT * FROM submissions WHERE reference_code=?').get(ref);
        if (!row) return errorPage('Submission not found.',404);
        const notes = db.prepare('SELECT n.note,n.created_at,u.display_name FROM review_notes n JOIN staff_users u ON u.id=n.staff_user_id WHERE n.submission_id=? ORDER BY n.created_at DESC').all(row.id).map(n=>({...n,note:decryptPrivate(n.note,env)}));
        const history = db.prepare('SELECT e.to_status,e.reason,e.created_at,u.display_name FROM review_events e JOIN staff_users u ON u.id=e.staff_user_id WHERE e.submission_id=? ORDER BY e.created_at DESC').all(row.id);
        const uploads = db.prepare('SELECT id,original_name,detected_type,size_bytes,scan_status FROM uploads WHERE submission_id=? ORDER BY created_at').all(row.id);
        const submission = { ...row, title:decryptPrivate(row.title,env), essay_text:decryptPrivate(row.essay_text,env), university:row.university?decryptPrivate(row.university,env):null, country:row.country?decryptPrivate(row.country,env):null, application_prompt:row.application_prompt?decryptPrivate(row.application_prompt,env):null, contributor_note:row.contributor_note?decryptPrivate(row.contributor_note,env):null, attribution_name:row.attribution_name?decryptPrivate(row.attribution_name,env):null, contact_email:session.role==='reviewer'?'Hidden for reviewer role':decryptPrivate(row.contact_email_enc,env) };
        return htmlResponse(renderSubmissionDetail({user:session,submission,notes,history,uploads,csrf:session.csrf_token}),200,{ 'cache-control':'no-store' });
      }
      if (method === 'GET' && path === '/admin/team') {
        if (!session) return redirect('/admin/login');
        requireCapability(session,'team:manage');
        const users = db.prepare('SELECT id,email,display_name,role,is_active,created_at FROM staff_users ORDER BY created_at').all();
        return htmlResponse(renderAdminTeam({user:session,users,csrf:session.csrf_token}),200,{'cache-control':'no-store'});
      }
      if (method === 'GET' && path === '/admin/removals') {
        if (!session) return redirect('/admin/login');
        requireCapability(session,'status:update');
        const requests = db.prepare(`SELECT r.id,r.requester_email_enc,r.message,r.status,r.created_at,p.title AS essay_title
          FROM removal_requests r LEFT JOIN published_essays p ON p.id=r.essay_id ORDER BY r.created_at DESC LIMIT 100`).all()
          .map(r=>({...r,requester_email:decryptPrivate(r.requester_email_enc,env),message:decryptPrivate(r.message,env)}));
        return htmlResponse(renderAdminRemovals({user:session,requests,csrf:session.csrf_token}),200,{'cache-control':'no-store'});
      }
      if (method === 'GET' && path === '/admin/audit') {
        if (!session) return redirect('/admin/login');
        requireCapability(session,'audit:read');
        const events = db.prepare(`SELECT a.*,u.display_name FROM audit_events a LEFT JOIN staff_users u ON u.id=a.staff_user_id ORDER BY a.created_at DESC LIMIT 250`).all();
        return htmlResponse(renderAdminAudit({user:session,events}),200,{'cache-control':'no-store'});
      }
      if (method === 'GET' && path === '/admin/messages') {
        if (!session) return redirect('/admin/login');
        requireCapability(session,'team:manage');
        const messages = db.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 250').all()
          .map(m=>({...m,email:decryptPrivate(m.sender_email_enc,env),message:decryptPrivate(m.message,env)}));
        return htmlResponse(renderAdminMessages({user:session,messages}),200,{'cache-control':'no-store'});
      }
      if (method === 'GET' && path === '/admin/email') {
        if (!session) return redirect('/admin/login');
        requireCapability(session,'team:manage');
        const events = db.prepare('SELECT id,template_key,status,last_error_code,payload_json,created_at FROM email_outbox ORDER BY created_at DESC LIMIT 250').all().map(e=>({...e,payload_json:decryptPrivate(e.payload_json,env)}));
        return htmlResponse(renderAdminEmail({user:session,events}),200,{'cache-control':'no-store'});
      }
      if (method === 'POST' && path === '/api/admin/team') {
        if (!session) return jsonResponse({error:'Authentication required.'},401);
        requireCapability(session,'team:manage'); assertMutation(request,env,session);
        const form=await parseFormData(request);
        const email=safeText(form.get('email'),254,'Email',{min:5}).toLowerCase();
        const displayName=safeText(form.get('displayName'),100,'Display name',{min:2});
        const password=String(form.get('password')||'');
        const role=String(form.get('role')||'reviewer');
        if (!validateEmail(email)) throw Object.assign(new Error('Enter a valid email address.'),{status:400});
        if (password.length<14 || password.length>256) throw Object.assign(new Error('Password must be 14–256 characters.'),{status:400});
        if (!['administrator','editor','reviewer'].includes(role)) throw Object.assign(new Error('Invalid role.'),{status:400});
        if (db.prepare('SELECT 1 FROM staff_users WHERE email=?').get(email)) throw Object.assign(new Error('A staff account with that email already exists.'),{status:409});
        const hashed=hashPassword(password);
        const member=transaction(db,()=>{
          const created=createStaffUser(db,{email,displayName,passwordSalt:hashed.salt,passwordHash:hashed.hash,role});
          audit(db,session.id,'staff.created','staff_user',created.id,{role});
          return created;
        });
        return jsonResponse({ok:true,message:`Created ${role} account for ${email}.`},201);
      }
      const teamUpdate=path.match(/^\/api\/admin\/team\/([A-Fa-f0-9-]+)$/);
      if (method === 'POST' && teamUpdate) {
        if (!session) return jsonResponse({error:'Authentication required.'},401);
        requireCapability(session,'team:manage'); assertMutation(request,env,session);
        const targetId=teamUpdate[1];
        if (targetId===session.id) throw Object.assign(new Error('You cannot change your own role or deactivate your own account.'),{status:409});
        const form=await parseFormData(request);
        const role=String(form.get('role')||''); const isActive=String(form.get('isActive')||'')==='1'?1:0;
        if (!['administrator','editor','reviewer'].includes(role)) throw Object.assign(new Error('Invalid role.'),{status:400});
        const target=db.prepare('SELECT id,role,is_active FROM staff_users WHERE id=?').get(targetId);
        if (!target) return jsonResponse({error:'Staff account not found.'},404);
        if (target.role==='administrator' && (role!=='administrator'||!isActive) && target.is_active) {
          const admins=db.prepare("SELECT COUNT(*) AS n FROM staff_users WHERE role='administrator' AND is_active=1").get().n;
          if (admins<=1) throw Object.assign(new Error('At least one active administrator must remain.'),{status:409});
        }
        transaction(db,()=>{
          db.prepare('UPDATE staff_users SET role=?,is_active=?,updated_at=? WHERE id=?').run(role,isActive,isoNow(),targetId);
          if (!isActive) db.prepare('DELETE FROM staff_sessions WHERE staff_user_id=?').run(targetId);
          audit(db,session.id,'staff.updated','staff_user',targetId,{role,is_active:isActive});
        });
        return jsonResponse({ok:true,message:'Staff account updated.'});
      }
      const removalUpdate=path.match(/^\/api\/admin\/removals\/([A-Fa-f0-9-]+)$/);
      if (method === 'POST' && removalUpdate) {
        if (!session) return jsonResponse({error:'Authentication required.'},401);
        requireCapability(session,'status:update'); assertMutation(request,env,session);
        const form=await parseFormData(request); const status=String(form.get('status')||'');
        if (!['reviewing','completed','declined'].includes(status)) throw Object.assign(new Error('Invalid removal-request status.'),{status:400});
        const row=db.prepare('SELECT * FROM removal_requests WHERE id=?').get(removalUpdate[1]);
        if (!row) return jsonResponse({error:'Removal request not found.'},404);
        transaction(db,()=>{
          db.prepare('UPDATE removal_requests SET status=?,updated_at=? WHERE id=?').run(status,isoNow(),row.id);
          if (status==='completed' && row.essay_id) {
            db.prepare("UPDATE published_essays SET visibility='unpublished',updated_at=? WHERE id=?").run(isoNow(),row.essay_id);
            if (row.submission_id) db.prepare("UPDATE submissions SET status='withdrawn',updated_at=? WHERE id=?").run(isoNow(),row.submission_id);
          }
          audit(db,session.id,'removal_request.updated','removal_request',row.id,{status});
        });
        return jsonResponse({ok:true,message:status==='completed'?'Request completed; linked essay is no longer public.':'Removal request updated.'});
      }
      if (method === 'POST' && path === '/api/admin/logout') {
        if (!session) return redirect('/admin/login');
        if (!isSameOrigin(request,env)) return redirect('/admin/login?error=origin');
        const logoutForm = await parseFormData(request);
        if (!secureEqual(String(logoutForm.get('csrf')||''),session.csrf_token)) return redirect('/admin');
        transaction(db,()=>{
          db.prepare('DELETE FROM staff_sessions WHERE id=?').run(session.session_id);
          audit(db,session.id,'staff.logout','staff_user',session.id);
        });
        return redirect('/admin/login',303,{ 'set-cookie':clearCookie('tes_session',env.NODE_ENV==='production') });
      }
      const adminMatch = path.match(/^\/api\/admin\/submissions\/([A-Z0-9-]+)\/(note|status|publish|unpublish)$/);
      if (method === 'POST' && adminMatch) {
        if (!session) return jsonResponse({error:'Authentication required.'},401);
        const [,ref,action] = adminMatch;
        requireCapability(session, action==='note'?'note:create':action==='status'?'status:update':action==='publish'?'essay:publish':'essay:unpublish');
        assertMutation(request,env,session);
        const form = await parseFormData(request);
        const submission = db.prepare('SELECT * FROM submissions WHERE reference_code=?').get(ref);
        if (!submission) return jsonResponse({error:'Submission not found.'},404);
        if (action === 'note') {
          const note = safeText(form.get('note'),3000,'Note',{min:2});
          transaction(db,()=>{
            db.prepare('INSERT INTO review_notes (id,submission_id,staff_user_id,note,created_at) VALUES (?,?,?,?,?)').run(newId(),submission.id,session.id,encryptPrivate(note,env),isoNow());
            audit(db,session.id,'submission.note_added','submission',submission.id);
          });
          return jsonResponse({ok:true,message:'Note saved.'});
        }
        if (action === 'status') {
          const next = String(form.get('status')||'');
          const reason = safeText(form.get('reason'),500,'Reason',{optional:true});
          if (!STATUSES.has(next) || next==='published' || !(TRANSITIONS[submission.status]?.has(next))) throw Object.assign(new Error(`The transition from ${submission.status} to ${next} is not allowed.`),{status:409});
          if (next==='approved' && submission.guardian_consent_status==='pending') throw Object.assign(new Error('This submission is awaiting its additional permission check and cannot be approved.'),{status:409});
          transaction(db,()=>{
            db.prepare('UPDATE submissions SET status=?,updated_at=? WHERE id=?').run(next,isoNow(),submission.id);
            db.prepare('INSERT INTO review_events (id,submission_id,staff_user_id,from_status,to_status,reason,created_at) VALUES (?,?,?,?,?,?,?)').run(newId(),submission.id,session.id,submission.status,next,reason,isoNow());
            audit(db,session.id,'submission.status_changed','submission',submission.id,{from:submission.status,to:next});
          });
          return jsonResponse({ok:true,message:`Status changed to ${next.replaceAll('_',' ')}.`});
        }
        if (action === 'publish') {
          if (!['approved','scheduled'].includes(submission.status)) throw Object.assign(new Error('Only approved or scheduled essays can be published.'),{status:409});
          if (submission.guardian_consent_status==='pending') throw Object.assign(new Error('The additional permission check is not complete.'),{status:409});
          const publicTitle=decryptPrivate(submission.title,env);
          const publicText=decryptPrivate(submission.essay_text,env);
          const publicUniversity=submission.university?decryptPrivate(submission.university,env):null;
          const publicCountry=submission.country?decryptPrivate(submission.country,env):null;
          const publicNote=submission.contributor_note?decryptPrivate(submission.contributor_note,env):null;
          const publicName=submission.attribution_name?decryptPrivate(submission.attribution_name,env):null;
          const attribution = submission.attribution_type==='anonymous' ? 'Anonymous' : publicName || 'Contributor';
          const baseSlug = slugify(publicTitle);
          const slug = `${baseSlug}-${submission.id.slice(0,6)}`;
          const existing = db.prepare('SELECT id FROM published_essays WHERE submission_id=?').get(submission.id);
          transaction(db,()=>{
          let id;
          if (existing) {
            id = existing.id;
            db.prepare(`UPDATE published_essays SET slug=?,title=?,category=?,essay_text=?,university=?,country=?,application_year=?,attribution=?,contributor_note=?,visibility='published',published_at=?,updated_at=? WHERE id=?`)
              .run(slug,publicTitle,submission.category,publicText,publicUniversity,publicCountry,submission.application_year,attribution,publicNote,isoNow(),isoNow(),id);
          } else {
            id = newId();
            db.prepare(`INSERT INTO published_essays (id,submission_id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,visibility,published_at,created_at,updated_at)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,'published',?,?,?)`)
              .run(id,submission.id,slug,publicTitle,submission.category,publicText,publicUniversity,publicCountry,submission.application_year,attribution,publicNote,isoNow(),isoNow(),isoNow());
          }
          db.prepare("UPDATE submissions SET status='published',updated_at=? WHERE id=?").run(isoNow(),submission.id);
          db.prepare('INSERT INTO review_events (id,submission_id,staff_user_id,from_status,to_status,reason,created_at) VALUES (?,?,?,?,?,?,?)').run(newId(),submission.id,session.id,submission.status,'published',null,isoNow());
          audit(db,session.id,'essay.published','published_essay',id,{slug});
          return id;
          });
          return jsonResponse({ok:true,message:'Essay published.',url:`/essays/${slug}`});
        }
        if (action === 'unpublish') {
          const essay = db.prepare('SELECT * FROM published_essays WHERE submission_id=?').get(submission.id);
          if (!essay || essay.visibility!=='published') throw Object.assign(new Error('This essay is not currently published.'),{status:409});
          transaction(db,()=>{
            db.prepare("UPDATE published_essays SET visibility='unpublished',updated_at=? WHERE id=?").run(isoNow(),essay.id);
            db.prepare("UPDATE submissions SET status='approved',updated_at=? WHERE id=?").run(isoNow(),submission.id);
            db.prepare('INSERT INTO review_events (id,submission_id,staff_user_id,from_status,to_status,reason,created_at) VALUES (?,?,?,?,?,?,?)').run(newId(),submission.id,session.id,'published','approved','Unpublished by editor.',isoNow());
            audit(db,session.id,'essay.unpublished','published_essay',essay.id,{slug:essay.slug});
          });
          return jsonResponse({ok:true,message:'Essay unpublished.'});
        }
      }
      const guardianMatch = path.match(/^\/api\/admin\/submissions\/([A-Z0-9-]+)\/guardian-verify$/);
      if (method === 'POST' && guardianMatch) {
        if (!session) return jsonResponse({error:'Authentication required.'},401);
        requireCapability(session,'guardian:verify');
        assertMutation(request,env,session);
        const ref = guardianMatch[1];
        const form = await parseFormData(request);
        const confirmation = String(form.get('confirmation') || '');
        const reason = safeText(form.get('reason'),500,'Verification note',{min:10});
        if (confirmation !== 'verified') throw Object.assign(new Error('Confirm that the additional permission check has been completed.'),{status:400});
        const row = db.prepare('SELECT id,status,guardian_consent_status FROM submissions WHERE reference_code=?').get(ref);
        if (!row) return jsonResponse({error:'Submission not found.'},404);
        if (row.guardian_consent_status !== 'pending') throw Object.assign(new Error('This submission is not awaiting an additional permission check.'),{status:409});
        transaction(db,()=>{
          db.prepare("UPDATE submissions SET guardian_consent_status='verified',updated_at=? WHERE id=?").run(isoNow(),row.id);
          audit(db,session.id,'submission.guardian_permission_verified','submission',row.id,{reason});
        });
        return jsonResponse({ok:true,message:'Additional permission check recorded. The submission may now proceed through normal review.'});
      }
      const uploadMatch = path.match(/^\/api\/admin\/uploads\/([A-Fa-f0-9-]+)$/);
      if (method === 'GET' && uploadMatch) {
        if (!session) return jsonResponse({error:'Authentication required.'},401);
        requireCapability(session,'submission:read');
        const upload = db.prepare('SELECT * FROM uploads WHERE id=?').get(uploadMatch[1]);
        if (!upload || upload.scan_status !== 'clean') return jsonResponse({error:'The original document is unavailable until its security scan completes.'},404);
        const filePath = resolve(config.quarantineDir,upload.storage_key);
        const ciphertext = await readFile(filePath);
        const plaintext = decryptBytes(ciphertext,env);
        const safeName = upload.original_name.replace(/[\\"\r\n]/g,'_');
        return new Response(plaintext,{headers:{'content-type':upload.detected_type,'content-length':String(plaintext.length),'content-disposition':`attachment; filename=\"${safeName}\"`,'cache-control':'private,no-store','x-content-type-options':'nosniff'}});
      }
      if (method === 'GET' && path.startsWith('/api/private-files/')) return jsonResponse({error:'Private original documents are not publicly accessible.'},404);
      if (method === 'GET') {
        const page = path.slice(1);
        if (['about','guidelines','privacy','copyright','contact'].includes(page)) {
          const turnstileSiteKey = env.TURNSTILE_SITE_KEY || '';
          const turnstileEnabled = Boolean(turnstileSiteKey && env.TURNSTILE_SECRET_KEY);
          return htmlResponse(renderInfoPage(page,{baseUrl:env.PUBLIC_BASE_URL||'',turnstileSiteKey,turnstileEnabled}),200,{ 'cache-control': page === 'contact' ? 'no-store' : 'public,max-age=300' });
        }
      }
      return errorPage('We could not find that page.',404);
    } catch (error) {
      const status = Number(error.status) || 500;
      if (status >= 500) {
        // Deliberately do not log request bodies, essay text, email addresses, or cookies.
        console.error(`[TES] ${method} ${url.pathname} failed: ${error.name || 'Error'}`);
      }
      if (url.pathname.startsWith('/api/')) return jsonResponse({error:status>=500?'An unexpected error occurred. Please try again.':error.message},status);
      return errorPage(status>=500?'An unexpected error occurred. Please try again.':error.message,status);
    }
  };
}

async function serveStatic(path, contentType) {
  // Reference-server compatibility only: production Astro images are imported
  // from src/assets and emitted through astro:assets with fixed dimensions.
  const isBrandAlias = path.startsWith('/brand/');
  const root = isBrandAlias ? BRAND_ROOT : PUBLIC_ROOT;
  const relativePath = isBrandAlias ? path.slice('/brand'.length) : path;
  const safe = resolve(root, `.${relativePath}`);
  if (!safe.startsWith(root + sep)) return errorPage('Not found.',404);
  try {
    const info = await stat(safe);
    if (!info.isFile()) return errorPage('Not found.',404);
    const bytes = await readFile(safe);
    return new Response(bytes,{headers:{'content-type':contentType,'cache-control':'public,max-age=3600','x-content-type-options':'nosniff'}});
  } catch { return errorPage('Not found.',404); }
}
