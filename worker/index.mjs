import { z } from 'zod';
import {
  renderHome, renderBrowse, renderEssay, renderContribute, renderInfoPage,
  renderAdminDashboard, renderSubmissionDetail, renderAdminTeam,
  renderAdminRemovals, renderAdminAudit, renderAdminMessages, renderAdminEmail, renderMatching,
} from '../src/render.mjs';
import { escapeHtml, htmlResponse, jsonResponse, redirect, readRequestBody, requireMeaningfulText, safeText } from '../src/utils.mjs';
import { decryptPrivate, encryptPrivate, hmacHex, makeSlug, randomId, randomToken, safeEqual } from './crypto.mjs';
import { verifyAccessJwt } from './access.mjs';
import { THEME_TAGS, BACKGROUND_CATEGORIES, normalizeBackgroundCategory, normalizeIntendedMajor, parseThemeTags } from '../src/matching-taxonomy.mjs';
import { MATCHING_MAX_THEME_TAGS, MATCHING_MAX_QUERY_CHARS } from '../src/matching-constants.mjs';
import { processEmbeddingQueue, matchPublicEssays, deleteEssayVector, countEmbeddedEssays, isMatchingFeatureEnabled } from './matching.mjs';

const CONSENT_VERSION = 'tes-contributor-permission-v1';
const CONSENT_TEXT = 'I confirm that this is my work or that I have authority to share it. I retain copyright and grant The Essay Shelf non-exclusive permission to display the essay publicly if it is approved. TES may make formatting changes; substantive edits require my approval. I may request removal.';
const MAX_FORM_BYTES = 160 * 1024;
const MAX_ESSAY_CHARS = 30_000;
const MAX_TITLE_CHARS = 150;
const MAX_CONTRIBUTOR_NOTE_CHARS = 500;
const MAX_PUBLIC_NAME_CHARS = 80;
const CATEGORIES = new Set([
  'Personal statement', 'Community and identity', 'Academic interest',
  'Challenge and growth', 'Why this university', 'Extracurricular experience', 'Other supplement',
]);
const TRANSITIONS = {
  submitted: new Set(['initial_screening','under_review','needs_information','declined','withdrawn']),
  initial_screening: new Set(['under_review','needs_information','approved','declined','withdrawn']),
  under_review: new Set(['needs_information','approved','declined','withdrawn']),
  needs_information: new Set(['under_review','approved','declined','withdrawn']),
  approved: new Set(['scheduled','withdrawn']),
  scheduled: new Set(['approved','withdrawn']),
  declined: new Set(['under_review','withdrawn']),
  published: new Set(['removal_requested','withdrawn']),
  removal_requested: new Set(['published','withdrawn']),
};
const CAPABILITIES = {
  reviewer: new Set(['submission:read','note:create']),
  editor: new Set(['submission:read','note:create','status:update','essay:publish','essay:unpublish','submission:assign','submission:tag']),
  administrator: new Set(['submission:read','note:create','status:update','essay:publish','essay:unpublish','submission:assign','submission:tag','team:manage','audit:read','guardian:verify']),
};
const SITE_PAGES = ['about','guidelines','privacy','copyright','contact'];
const PUBLIC_FORM_SCHEMAS = Object.freeze({
  submission: Object.freeze({
    contactEmail: { max: 254, label: 'Email address' },
    title: { max: MAX_TITLE_CHARS, label: 'Essay title' },
    category: { max: 80, label: 'Essay category' },
    essayText: { max: MAX_ESSAY_CHARS, label: 'Essay text' },
    attributionType: { max: 30 },
    ageGroup: { max: 30 },
    consent: { max: 8, values: ['yes'] },
    thirdPartyCheck: { max: 8, values: ['yes'] },
    idempotencyKey: { max: 100 },
    consentVersion: { max: 80 },
    university: { max: 140 },
    universityOther: { max: 140 },
    country: { max: 90 },
    countryOther: { max: 90 },
    applicationYear: { max: 4 },
    applicationPrompt: { max: 600 },
    contributorNote: { max: MAX_CONTRIBUTOR_NOTE_CHARS },
    attributionName: { max: MAX_PUBLIC_NAME_CHARS, label: 'Display name' },
    website: { max: 2048 },
    'cf-turnstile-response': { max: 2048 },
    originalFile: { type: 'file' },
  }),
  matching: Object.freeze({
    description: { max: MATCHING_MAX_QUERY_CHARS, label: 'Description' },
    website: { max: 2048 },
    'cf-turnstile-response': { max: 2048 },
  }),
  contact: Object.freeze({
    email: { max: 254, label: 'Email address' },
    message: { max: 3000, label: 'Message' },
    website: { max: 2048 },
    'cf-turnstile-response': { max: 2048 },
  }),
  removal: Object.freeze({
    email: { max: 254 },
    message: { max: 3000 },
    slug: { max: 100 },
    website: { max: 2048 },
    'cf-turnstile-response': { max: 2048 },
  }),
});

function assertPublicFormSchema(form, schemaName) {
  const rules = PUBLIC_FORM_SCHEMAS[schemaName];
  if (!rules) throw new Error('Unknown public form schema.');

  const data = Object.create(null);
  for (const [name, value] of form.entries()) {
    const rule = rules[name];
    if (!rule) {
      throw Object.assign(new Error('The submitted form contains an unexpected field. Please refresh and try again.'), { status: 400 });
    }
    if (form.getAll(name).length !== 1) {
      throw Object.assign(new Error('The submitted form contains a repeated field. Please review it and try again.'), { status: 400 });
    }
    data[name] = value;
  }

  const shape = Object.fromEntries(Object.entries(rules).map(([name, rule]) => {
    if (rule.type === 'file') {
      return [name, z.custom((value) => value !== null && typeof value === 'object' && Number.isFinite(Number(value.size)), {
        message: 'The submitted file field is invalid.',
      }).optional()];
    }
    const label = rule.label || name;
    let field = z.string().max(rule.max, {
      message: label + ' is invalid or exceeds the allowed length.',
    });
    if (name === 'email' || name === 'contactEmail') {
      field = field.email({ message: 'Enter a valid email address.' });
    }
    if (rule.values) {
      field = field.refine((value) => rule.values.includes(value), {
        message: label + ' contains an unsupported value.',
      });
    }
    return [name, field.optional()];
  }));

  const result = z.object(shape).strict().safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const message = issue?.message || 'The submitted form is invalid. Please review it and try again.';
    throw Object.assign(new Error(message), { status: 400 });
  }
}

const encoder = new TextEncoder();

const dbFirst = (db, sql, ...values) => db.prepare(sql).bind(...values).first();
const dbAll = async (db, sql, ...values) => (await db.prepare(sql).bind(...values).all()).results || [];
const dbRun = (db, sql, ...values) => db.prepare(sql).bind(...values).run();
const nowIso = () => new Date().toISOString();
const escapeLike = value => String(value).replace(/[\\%_]/g, char => `\\${char}`);
const isEmail = (value) => {
  if (typeof value !== 'string' || value.length > 254 || value.length < 6) return false;
  const at = value.lastIndexOf('@');
  if (at < 1 || at > 64 || at !== value.indexOf('@')) return false;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^`{|}~-]+$/.test(local)) return false;
  if (domain.length > 253 || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) return false;
  const labels = domain.split('.');
  return labels.every((label) => label.length > 0 && label.length <= 63
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label))
    && /^[A-Za-z]{2,63}$/.test(labels.at(-1));
};

function siteBase(request, env) {
  const requestUrl = new URL(request.url);
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(requestUrl.hostname);
  const configured = String(env.PUBLIC_BASE_URL || '').trim();
  const placeholder = /YOUR_DOMAIN|example\.(com|test)$/i.test(configured);
  if (localHost || !configured || placeholder) return requestUrl.origin;
  try { return new URL(configured).origin; }
  catch { return requestUrl.origin; }
}

function createCspNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  let binary = '';
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary);
}

async function responseWithSecurity(response, request, env, nonce) {
  const headers = new Headers(response.headers);
  let body = response.body;
  if ((headers.get('content-type') || '').includes('text/html')) {
    const html = await response.text();
    body = html.replace(/<script type="application\/ld\+json">/g, `<script type="application/ld+json" nonce="${nonce}">`);
  }
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('cross-origin-opener-policy', 'same-origin');
  headers.set('cross-origin-resource-policy', 'same-origin');
  headers.set('x-frame-options', 'DENY');
  headers.set('x-permitted-cross-domain-policies', 'none');
  const csp = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com",
    "connect-src 'self' https://challenges.cloudflare.com",
    "manifest-src 'self'",
  ];
  if (new URL(request.url).protocol === 'https:') {
    csp.push('upgrade-insecure-requests');
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  }
  headers.set('content-security-policy', csp.join('; '));
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

function errorResponse(message, status = 400) {
  return htmlResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${status} · The Essay Shelf</title><link rel="stylesheet" href="/css/site.css"></head><body><main class="error-page"><p class="eyebrow">The Essay Shelf</p><h1>We couldn't complete that request.</h1><p>${escapeHtml(message)}</p><a class="button button-primary" href="/">Return to the shelf</a></main></body></html>`, status, { 'cache-control': 'no-store' });
}

function cookieValue(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try { return decodeURIComponent(rest.join('=')); } catch { return ''; }
    }
  }
  return '';
}

function newCsrfCookie() {
  const token = randomToken(32);
  return {
    token,
    cookie: `__Host-tes_admin_csrf=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=43200`,
  };
}

function assertOrigin(request, env) {
  const origin = request.headers.get('origin');
  if (!origin || origin !== siteBase(request, env)) {
    throw Object.assign(new Error('Cross-origin request rejected.'), { status: 403 });
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && !['same-origin','none'].includes(fetchSite)) {
    throw Object.assign(new Error('Cross-site request rejected.'), { status: 403 });
  }
}

function assertCsrf(request, env, form = null) {
  assertOrigin(request, env);
  const cookie = cookieValue(request, '__Host-tes_admin_csrf');
  const supplied = request.headers.get('x-csrf-token') || String(form?.get('csrf') || '');
  if (!cookie || !supplied || !safeEqual(cookie, supplied)) {
    throw Object.assign(new Error('The security token expired. Refresh the page and try again.'), { status: 403 });
  }
}

async function readForm(request, maxBytes = MAX_FORM_BYTES) {
  const contentType = (request.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
  if (!['multipart/form-data','application/x-www-form-urlencoded'].includes(contentType)) {
    throw Object.assign(new Error('This endpoint expects form data.'), { status: 415 });
  }
  const bytes = await readRequestBody(request, maxBytes);
  try {
    const replay = new Request(request.url, { method: 'POST', headers: request.headers, body: bytes });
    return await replay.formData();
  } catch {
    throw Object.assign(new Error('The submitted form could not be read. Please refresh and try again.'), { status: 400 });
  }
}

async function enforceEdgeRateLimit(request, env, bindingName, action) {
  const binding = env[bindingName];
  if (!binding?.limit) {
    if (env.RATE_LIMIT_REQUIRED === 'true') {
      throw Object.assign(new Error('Request protection is temporarily unavailable. Please try again later.'), { status: 503 });
    }
    // Local development and offline tests retain the D1-backed rate limiter.
    return true;
  }
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) {
    throw Object.assign(new Error('Request protection could not identify this connection.'), { status: 503 });
  }
  const hostname = new URL(request.url).hostname;
  try {
    const result = await binding.limit({ key: `${hostname}:${action}:${ip}` });
    return result?.success === true;
  } catch {
    throw Object.assign(new Error('Request protection is temporarily unavailable. Please try again later.'), { status: 503 });
  }
}

async function rateLimit(db, request, env, action, max, windowMinutes) {
  const ip = request.headers.get('cf-connecting-ip') || 'missing-cloudflare-ip';
  const subjectHash = await hmacHex(`${action}:${ip}`, env.EMAIL_HASH_KEY);
  const now = nowIso();
  const cutoff = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  const result = await dbRun(db, `INSERT INTO rate_limit_events (id,subject_hash,action,created_at)
    SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM rate_limit_events WHERE subject_hash=? AND action=? AND created_at>=?) < ?`,
    randomId(), subjectHash, action, now, subjectHash, action, cutoff, max);
  return Number(result.meta?.changes || 0) > 0;
}

async function verifyTurnstile(token, request, env, expectedAction = 'tes_contribute') {
  if (!token || !env.TURNSTILE_SECRET_KEY) return false;
  try {
    const payload = new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY,
      response: token,
      idempotency_key: randomId(),
    });
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: payload, signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return false;
    const result = await response.json();
    if (result.success !== true) return false;
    const hostname = new URL(request.url).hostname;
    if (result.hostname !== hostname) return false;
    if (result.action !== expectedAction) return false;
    return true;
  } catch { return false; }
}

async function getFilters(db) {
  const [categories, universities, countries, years] = await Promise.all([
    dbAll(db, "SELECT DISTINCT category AS value FROM published_essays WHERE visibility='published' ORDER BY category"),
    dbAll(db, "SELECT DISTINCT university AS value FROM published_essays WHERE visibility='published' AND university IS NOT NULL AND university<>'' ORDER BY university"),
    dbAll(db, "SELECT DISTINCT country AS value FROM published_essays WHERE visibility='published' AND country IS NOT NULL AND country<>'' ORDER BY country"),
    dbAll(db, "SELECT DISTINCT application_year AS value FROM published_essays WHERE visibility='published' AND application_year IS NOT NULL ORDER BY application_year DESC"),
  ]);
  return { categories: categories.map(row => row.value), universities: universities.map(row => row.value), countries: countries.map(row => row.value), years: years.map(row => row.value) };
}

async function listPublished(db, { q = '', category = '', university = '', country = '', year = '', page = 1, pageSize = 9 } = {}) {
  const normalizedQuery = String(q).trim().slice(0, 100);
  const pattern = normalizedQuery ? `%${escapeLike(normalizedQuery)}%` : null;
  const categoryValue = category ? String(category).slice(0, 80) : null;
  const universityValue = university ? String(university).slice(0, 140) : null;
  const countryValue = country ? String(country).slice(0, 90) : null;
  const yearValue = /^\d{4}$/.test(String(year)) ? Number(year) : null;

  // Fixed SQL: filter values are bound parameters; no query text is assembled.
  const args = [pattern, pattern, pattern, pattern, categoryValue, categoryValue, universityValue, universityValue, countryValue, countryValue, yearValue, yearValue];
  const count = await dbFirst(db, "SELECT COUNT(*) AS count FROM published_essays WHERE visibility='published' AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?)", ...args);
  const safePageSize = Math.min(30, Math.max(1, Number(pageSize) || 9));
  const total = Number(count?.count || 0);
  const pages = Math.max(1, Math.ceil(total / safePageSize));
  const currentPage = Math.min(pages, Math.max(1, Number(page) || 1));
  const rows = await dbAll(db, `SELECT id,slug,title,category,university,country,application_year,attribution,contributor_note,substr(essay_text,1,320) AS excerpt,published_at
    FROM published_essays
    WHERE visibility='published'
      AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\')
      AND (? IS NULL OR category=?)
      AND (? IS NULL OR university=?)
      AND (? IS NULL OR country=?)
      AND (? IS NULL OR application_year=?)
    ORDER BY published_at DESC,title COLLATE NOCASE LIMIT ? OFFSET ?`,
  ...args, safePageSize, (currentPage - 1) * safePageSize);
  return { rows, total, page: currentPage, pages, pageSize: safePageSize };
}

function publicJson(data, status = 200) {
  return jsonResponse(data, status, { 'cache-control': 'no-store' });
}

async function staffForRequest(request, env) {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) throw Object.assign(new Error('Cloudflare Access authentication is required.'), { status: 401 });
  let claims;
  try { claims = await verifyAccessJwt(token, env); }
  catch (error) { throw Object.assign(new Error('Your staff sign-in could not be verified. Please sign in again.'), { status: 403, cause: error }); }
  let staff = await dbFirst(env.DB, `SELECT id,email,display_name,role,is_active,access_subject FROM staff_users WHERE email=? COLLATE NOCASE`, claims.email);
  if (!staff && env.BOOTSTRAP_ADMIN_EMAIL && claims.email.toLowerCase() === String(env.BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase()) {
    // First production administrator is bootstrapped only through a valid Access
    // JWT for the one configured email, and only while no active administrator exists.
    const now = nowIso();
    const proposedName = String(claims.name || claims.email.split('@')[0] || '').trim();
    const displayName = safeText(proposedName.length >= 2 ? proposedName : 'TES Administrator', 100, 'Display name', { min: 2 });
    await dbRun(env.DB, `INSERT INTO staff_users
      (id,email,display_name,role,is_active,access_subject,created_at,updated_at)
      SELECT ?,?,?, 'administrator',1,?,?,?
      WHERE lower(?)=lower(?) AND NOT EXISTS (SELECT 1 FROM staff_users WHERE role='administrator' AND is_active=1)
      ON CONFLICT(email) DO NOTHING`,
    randomId(), claims.email, displayName, claims.sub, now, now, claims.email, env.BOOTSTRAP_ADMIN_EMAIL);
    staff = await dbFirst(env.DB, `SELECT id,email,display_name,role,is_active,access_subject FROM staff_users WHERE email=? COLLATE NOCASE`, claims.email);
  }
  if (!staff || !staff.is_active) throw Object.assign(new Error('This identity does not have an active TES staff role.'), { status: 403 });
  if (staff.access_subject && staff.access_subject !== claims.sub) {
    throw Object.assign(new Error('This staff identity has changed. Contact an administrator.'), { status: 403 });
  }
  if (!staff.access_subject && claims.sub) {
    await dbRun(env.DB, 'UPDATE staff_users SET access_subject=?,updated_at=? WHERE id=? AND access_subject IS NULL', claims.sub, nowIso(), staff.id);
  }
  return { ...staff, is_active: Number(staff.is_active) === 1, access_email: claims.email };
}

function requireCapability(user, capability) {
  if (!user || !CAPABILITIES[user.role]?.has(capability)) {
    throw Object.assign(new Error('You do not have permission to perform this action.'), { status: 403 });
  }
}

async function audit(db, staffId, action, entityType, entityId, metadata = {}) {
  await dbRun(db, `INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
    VALUES (?,?,?,?,?,?,?)`, randomId(), staffId || null, action, entityType, entityId || null, JSON.stringify(metadata), nowIso());
}

async function queueEmail(db, env, { submissionId = null, recipientEnc, templateKey, payload }) {
  const now = nowIso();
  const encryptedPayload = await encryptPrivate(JSON.stringify(payload), env);
  return dbRun(db, `INSERT INTO email_outbox
    (id,submission_id,recipient_enc,template_key,payload_json,status,attempts,next_attempt_at,created_at,updated_at)
    VALUES (?,?,?,?,?,'queued',0,?,?,?)`,
  randomId(), submissionId, recipientEnc, templateKey, encryptedPayload, now, now, now);
}

async function createSubmission(request, env, ctx) {
  assertOrigin(request, env);
  const form = await readForm(request);
  if (String(form.get('website') || '').trim()) return publicJson({ ok: true, reference: 'TES-RECEIVED' }, 202);
  assertPublicFormSchema(form, 'submission');
  // A stable form key must be checked before one-time Turnstile verification and
  // rate limiting. This lets a contributor safely retry after a lost response.
  const idempotencyKey = safeText(form.get('idempotencyKey'), 100, 'Submission key', { min: 24 });
  if (!/^[A-Za-z0-9_-]{24,100}$/.test(idempotencyKey)) throw Object.assign(new Error('Refresh the form and try again.'), { status: 400 });
  const previous = await dbFirst(env.DB, 'SELECT response_json FROM idempotency_records WHERE key=?', idempotencyKey);
  if (previous) return publicJson(JSON.parse(previous.response_json), 200);
  if (!await enforceEdgeRateLimit(request, env, 'SUBMISSION_RATE_LIMITER', 'submission')) {
    return publicJson({ error: 'Too many submissions from this connection. Please try again later.' }, 429);
  }
  if (!await rateLimit(env.DB, request, env, 'submission', 3, 60)) {
    return publicJson({ error: 'Too many submissions from this connection. Please try again later.' }, 429);
  }
  const uploadedFile = form.get('originalFile');
  if (uploadedFile && typeof uploadedFile === 'object' && Number(uploadedFile.size) > 0) {
    return publicJson({ error: 'Original document uploads are temporarily unavailable. Please paste your essay text into the form.' }, 415);
  }
  const contactEmail = safeText(form.get('contactEmail'), 254, 'Email address', { min: 5 });
  if (!isEmail(contactEmail)) throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
  const title = requireMeaningfulText(safeText(form.get('title'), MAX_TITLE_CHARS, 'Essay title', { min: 3 }), 'Essay title', { minLettersOrNumbers: 3, minDistinct: 3, maxDominantShare: 0.82 });
  const category = safeText(form.get('category'), 80, 'Category', { min: 3 });
  if (!CATEGORIES.has(category)) throw Object.assign(new Error('Choose one of the listed essay categories.'), { status: 400 });
  const essayText = requireMeaningfulText(safeText(form.get('essayText'), MAX_ESSAY_CHARS, 'Essay text', { min: 120 }), 'Essay text', { minLettersOrNumbers: 60, minDistinct: 8, maxDominantShare: 0.45 });
  const university = safeText(form.get('university'), 140, 'University', { optional: true });
  const country = safeText(form.get('country'), 90, 'Country', { optional: true });
  const prompt = safeText(form.get('applicationPrompt'), 600, 'Prompt', { optional: true });
  const contributorNote = safeText(form.get('contributorNote'), MAX_CONTRIBUTOR_NOTE_CHARS, 'Contributor note', { optional: true });
  const yearText = String(form.get('applicationYear') || '').trim();
  const applicationYear = yearText ? Number(yearText) : null;
  if (applicationYear !== null && (!Number.isInteger(applicationYear) || applicationYear < 2000 || applicationYear > 2100)) {
    throw Object.assign(new Error('Enter a valid application year.'), { status: 400 });
  }
  const attributionType = String(form.get('attributionType') || '');
  if (!['full_name','first_name','preferred_name','anonymous'].includes(attributionType)) {
    throw Object.assign(new Error('Choose an attribution option.'), { status: 400 });
  }
  let attributionName = attributionType === 'anonymous' ? null : requireMeaningfulText(safeText(form.get('attributionName'), MAX_PUBLIC_NAME_CHARS, 'Display name', { min: 2 }), 'Display name', { minLettersOrNumbers: 2, minDistinct: 2, maxDominantShare: 0.85 });
  if (attributionType === 'first_name' && attributionName) attributionName = attributionName.split(/\s+/)[0];
  if (form.get('consent') !== 'yes' || form.get('thirdPartyCheck') !== 'yes') {
    throw Object.assign(new Error('Please confirm the permission and privacy statements.'), { status: 400 });
  }
  if (String(form.get('consentVersion') || '') !== CONSENT_VERSION) {
    throw Object.assign(new Error('Please refresh the page and read the current permission statement.'), { status: 400 });
  }
  const ageGroup = String(form.get('ageGroup') || '');
  if (!['adult','minor'].includes(ageGroup)) throw Object.assign(new Error('Choose an age confirmation.'), { status: 400 });
  if (!await verifyTurnstile(String(form.get('cf-turnstile-response') || ''), request, env)) {
    throw Object.assign(new Error('Spam verification failed. Please complete the verification and try again.'), { status: 403 });
  }

  const id = randomId();
  const reference = `TES-${randomToken(4).toUpperCase()}`;
  const now = nowIso();
  const encrypted = await Promise.all([
    encryptPrivate(title, env), encryptPrivate(essayText, env),
    university ? encryptPrivate(university, env) : null,
    country ? encryptPrivate(country, env) : null,
    prompt ? encryptPrivate(prompt, env) : null,
    contributorNote ? encryptPrivate(contributorNote, env) : null,
    attributionName ? encryptPrivate(attributionName, env) : null,
    encryptPrivate(contactEmail, env), hmacHex(contactEmail.trim().toLowerCase(), env.EMAIL_HASH_KEY),
  ]);
  const [titleEnc, essayEnc, universityEnc, countryEnc, promptEnc, noteEnc, nameEnc, emailEnc, emailHash] = encrypted;
  const guardianStatus = ageGroup === 'minor' ? 'pending' : 'not_required';
  const responseBody = {
    ok: true,
    reference,
    message: 'Your essay has been received for editorial review. This does not mean it has been approved or published.',
  };
  const payloadEnc = await encryptPrivate(JSON.stringify({ reference, title }), env);
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO submissions
        (id,reference_code,status,title,category,essay_text,university,country,application_year,application_prompt,contributor_note,
         attribution_type,attribution_name,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,
         guardian_consent_status,idempotency_key,created_at,updated_at)
        VALUES (?,?,'submitted',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(idempotency_key) DO NOTHING`)
        .bind(id, reference, titleEnc, category, essayEnc, universityEnc, countryEnc, applicationYear, promptEnc, noteEnc,
          attributionType, nameEnc, emailEnc, emailHash, CONSENT_VERSION, CONSENT_TEXT, now, guardianStatus, idempotencyKey, now, now),
      env.DB.prepare(`INSERT OR IGNORE INTO idempotency_records (key,response_json,created_at)
        SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM submissions WHERE id=? AND idempotency_key=?)`)
        .bind(idempotencyKey, JSON.stringify(responseBody), now, id, idempotencyKey),
      env.DB.prepare(`INSERT INTO email_outbox
        (id,submission_id,recipient_enc,template_key,payload_json,status,attempts,next_attempt_at,created_at,updated_at)
        SELECT ?,id,?,'submission_received',?,'queued',0,?,?,? FROM submissions
        WHERE id=? AND idempotency_key=?`)
        .bind(randomId(), emailEnc, payloadEnc, now, now, now, id, idempotencyKey),
    ]);
  } catch (error) {
    const duplicate = await dbFirst(env.DB, 'SELECT response_json FROM idempotency_records WHERE key=?', idempotencyKey);
    if (duplicate) return publicJson(JSON.parse(duplicate.response_json), 200);
    throw error;
  }
  const stored = await dbFirst(env.DB, 'SELECT response_json FROM idempotency_records WHERE key=?', idempotencyKey);
  if (!stored) throw Object.assign(new Error('We could not save your submission. Please try again with the same form open.'), { status: 503 });
  if (ctx?.waitUntil) ctx.waitUntil(drainOutbox(env).catch(() => {}));
  return publicJson(JSON.parse(stored.response_json), 201);
}

async function createContact(request, env) {
  assertOrigin(request, env);
  if (!await rateLimit(env.DB, request, env, 'contact', 5, 60)) return publicJson({ error: 'Too many messages. Try again later.' }, 429);
  const form = await readForm(request);
  if (String(form.get('website') || '').trim()) return publicJson({ ok: true }, 202);
  assertPublicFormSchema(form, 'contact');
  const email = safeText(form.get('email'), 254, 'Email address', { min: 5 });
  const message = safeText(form.get('message'), 3_000, 'Message', { min: 10 });
  if (!isEmail(email)) throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
  if (!await verifyTurnstile(String(form.get('cf-turnstile-response') || ''), request, env, 'tes_contact')) {
    throw Object.assign(new Error('Please complete the spam check before sending your message.'), { status: 403 });
  }
  const [emailEnc, messageEnc] = await Promise.all([encryptPrivate(email, env), encryptPrivate(message, env)]);
  const now = nowIso();
  await dbRun(env.DB, `INSERT INTO contact_messages (id,sender_email_enc,message,status,created_at,updated_at)
    VALUES (?,?,?,'received',?,?)`, randomId(), emailEnc, messageEnc, now, now);
  return publicJson({ ok: true, message: 'Your message has been received. The TES team will review it.' }, 201);
}

async function createRemovalRequest(request, env) {
  assertOrigin(request, env);
  if (!await rateLimit(env.DB, request, env, 'removal', 5, 60)) return publicJson({ error: 'Too many requests. Try again later.' }, 429);
  const form = await readForm(request);
  if (String(form.get('website') || '').trim()) return publicJson({ ok: true }, 202);
  assertPublicFormSchema(form, 'removal');
  const email = safeText(form.get('email'), 254, 'Email address', { min: 5 });
  const message = safeText(form.get('message'), 3_000, 'Message', { min: 10 });
  const slug = safeText(form.get('slug'), 100, 'Essay slug', { optional: true });
  if (!isEmail(email)) throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
  if (!await verifyTurnstile(String(form.get('cf-turnstile-response') || ''), request, env, 'tes_removal')) {
    throw Object.assign(new Error('Please complete the spam check before sending your request.'), { status: 403 });
  }
  const essay = slug ? await dbFirst(env.DB, "SELECT id,submission_id FROM published_essays WHERE slug=? AND visibility='published'", slug) : null;
  const [emailEnc, messageEnc] = await Promise.all([encryptPrivate(email, env), encryptPrivate(message, env)]);
  const now = nowIso();
  const requestId = randomId();
  const statements = [
    env.DB.prepare(`INSERT INTO removal_requests (id,submission_id,essay_id,requester_email_enc,message,status,created_at,updated_at)
      VALUES (?,?,?,?,?,'received',?,?)`).bind(requestId, essay?.submission_id || null, essay?.id || null, emailEnc, messageEnc, now, now),
  ];
  if (essay?.submission_id) {
    statements.push(
      env.DB.prepare("UPDATE submissions SET status='removal_requested',updated_at=? WHERE id=? AND status='published'").bind(now, essay.submission_id),
      env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
        VALUES (?,NULL,'removal_request.received','submission',?,'{}',?)`).bind(randomId(), essay.submission_id, now),
    );
  }
  await env.DB.batch(statements);
  return publicJson({ ok: true, message: 'Your request has been recorded.' }, 201);
}

async function createMatchingRequest(request, env) {
  assertOrigin(request, env);
  if (!env.AI || !env.ESSAY_VECTORS || !env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY) {
    return publicJson({ error: 'Personalized essay matching is being prepared. Browse the collection in the meantime.' }, 503);
  }
  if (!await enforceEdgeRateLimit(request, env, 'MATCHING_RATE_LIMITER', 'essay_match')) {
    return publicJson({ error: 'Too many matching requests. Please try again in a little while.' }, 429);
  }
  if (!await rateLimit(env.DB, request, env, 'essay_match', 12, 15)) {
    return publicJson({ error: 'Too many matching requests. Please try again in a little while.' }, 429);
  }
  const form = await readForm(request, 8 * 1024);
  if (String(form.get('website') || '').trim()) return publicJson({ ok: true, matches: [] }, 202);
  assertPublicFormSchema(form, 'matching');
  const description = requireMeaningfulText(
    safeText(form.get('description'), MATCHING_MAX_QUERY_CHARS, 'Description', { min: 10 }),
    'Description', { minLettersOrNumbers: 8, minDistinct: 4, maxDominantShare: 0.8 },
  );
  if (!await isMatchingFeatureEnabled(env.DB)) {
    return publicJson({ error: 'Personalized matching will open once 40 essays have been published.' }, 503);
  }
  if (!await verifyTurnstile(String(form.get('cf-turnstile-response') || ''), request, env, 'tes_match')) {
    throw Object.assign(new Error('Please complete the spam check before matching essays.'), { status: 403 });
  }
  try {
    const matches = await matchPublicEssays(env, description);
    return publicJson({ ok: true, matches });
  } catch {
    // Never attach reader text or upstream exception details to matching logs.
    console.error('embedding failed for match request');
    return publicJson({ error: 'The matching service could not complete that search. Please try again.' }, 503);
  }
}

async function ensureStaff(request, env) {
  return staffForRequest(request, env);
}

async function submissionForStaff(reference, user, env) {
  const row = await dbFirst(env.DB, 'SELECT * FROM submissions WHERE reference_code=?', reference);
  if (!row) return null;
  if (user.role === 'reviewer' && row.assigned_to !== user.id) return null;
  const [title, essayText, university, country, prompt, note, attributionName, email] = await Promise.all([
    decryptPrivate(row.title, env), decryptPrivate(row.essay_text, env),
    row.university ? decryptPrivate(row.university, env) : null,
    row.country ? decryptPrivate(row.country, env) : null,
    row.application_prompt ? decryptPrivate(row.application_prompt, env) : null,
    row.contributor_note ? decryptPrivate(row.contributor_note, env) : null,
    row.attribution_name ? decryptPrivate(row.attribution_name, env) : null,
    user.role === 'reviewer' ? Promise.resolve('Hidden for reviewer role') : decryptPrivate(row.contact_email_enc, env),
  ]);
  return { ...row, title, essay_text: essayText, university, country, application_prompt: prompt,
    contributor_note: note, attribution_name: attributionName, contact_email: email };
}

async function dashboard(request, env, user) {
  const csrf = newCsrfCookie();
  const reviewerOnly = user.role === 'reviewer';
  const submissions = await dbAll(env.DB, "SELECT s.id,s.reference_code,s.title,s.category,s.status,s.attribution_type,s.created_at,u.display_name AS assigned_name FROM submissions s LEFT JOIN staff_users u ON u.id=s.assigned_to WHERE (?=0 OR s.assigned_to=?) ORDER BY s.created_at DESC LIMIT 100", reviewerOnly ? 1 : 0, user.id);
  const rows = await Promise.all(submissions.map(async row => ({ ...row, title: await decryptPrivate(row.title, env) })));
  const [open, approved, published, removals] = await Promise.all([
    dbFirst(env.DB, "SELECT COUNT(*) AS n FROM submissions WHERE status IN ('submitted','initial_screening','under_review','needs_information')"),
    dbFirst(env.DB, "SELECT COUNT(*) AS n FROM submissions WHERE status IN ('approved','scheduled')"),
    dbFirst(env.DB, "SELECT COUNT(*) AS n FROM published_essays WHERE visibility='published'"),
    dbFirst(env.DB, "SELECT COUNT(*) AS n FROM removal_requests WHERE status IN ('received','reviewing')"),
  ]);
  const html = renderAdminDashboard({ user, submissions: rows, stats: { open: open.n, approved: approved.n, published: published.n, removals: removals.n }, csrf: csrf.token, preview: false });
  return htmlResponse(html, 200, { 'cache-control': 'no-store', 'set-cookie': csrf.cookie });
}

async function submissionDetail(request, env, user, reference) {
  const submission = await submissionForStaff(reference, user, env);
  if (!submission) return errorResponse('Submission not found.', 404);
  const [notesRows, history, reviewers, matchingState] = await Promise.all([
    dbAll(env.DB, `SELECT n.note,n.created_at,u.display_name FROM review_notes n JOIN staff_users u ON u.id=n.staff_user_id
      WHERE n.submission_id=? ORDER BY n.created_at DESC`, submission.id),
    dbAll(env.DB, `SELECT e.to_status,e.reason,e.created_at,u.display_name FROM review_events e JOIN staff_users u ON u.id=e.staff_user_id
      WHERE e.submission_id=? ORDER BY e.created_at DESC`, submission.id),
    ['administrator','editor'].includes(user.role)
      ? dbAll(env.DB, "SELECT id,display_name,email FROM staff_users WHERE role='reviewer' AND is_active=1 ORDER BY display_name")
      : Promise.resolve([]),
    dbFirst(env.DB, `SELECT embedding_status,embedding_attempts,embedded_at FROM published_essays
      WHERE submission_id=? AND visibility='published'`, submission.id),
  ]);
  const [notes, decodedHistory] = await Promise.all([
    Promise.all(notesRows.map(async note => ({ ...note, note: await decryptPrivate(note.note, env) }))),
    Promise.all(history.map(async event => ({ ...event, reason: event.reason ? await decryptPrivate(event.reason, env) : null }))),
  ]);
  const csrf = newCsrfCookie();
  const html = renderSubmissionDetail({ user, submission, notes, history: decodedHistory, uploads: [], reviewers, matchingState, csrf: csrf.token, preview: false });
  return htmlResponse(html, 200, { 'cache-control': 'no-store', 'set-cookie': csrf.cookie });
}

function capabilityForAction(action) {
  return ({ note: 'note:create', status: 'status:update', publish: 'essay:publish', unpublish: 'essay:unpublish', assign: 'submission:assign', 'matching-tags': 'submission:tag', 'matching-retry': 'submission:tag' })[action];
}

async function addReviewNote(env, user, submission, form) {
  const note = safeText(form.get('note'), 3_000, 'Note', { min: 2 });
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO review_notes (id,submission_id,staff_user_id,note,created_at) VALUES (?,?,?,?,?)')
      .bind(randomId(), submission.id, user.id, await encryptPrivate(note, env), now),
    env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
      VALUES (?,?, 'submission.note_added','submission',?,'{}',?)`).bind(randomId(), user.id, submission.id, now),
  ]);
}

async function changeStatus(env, user, submission, form) {
  const next = String(form.get('status') || '');
  const reason = safeText(form.get('reason'), 500, 'Reason', { optional: true });
  if (!TRANSITIONS[submission.status]?.has(next) || next === 'published') {
    throw Object.assign(new Error(`The transition from ${submission.status} to ${next} is not allowed.`), { status: 409 });
  }
  if (next === 'approved' && submission.guardian_consent_status === 'pending') {
    throw Object.assign(new Error('This submission is awaiting its additional permission check and cannot be approved.'), { status: 409 });
  }
  const now = nowIso();
  const stmts = [
    env.DB.prepare('UPDATE submissions SET status=?,updated_at=? WHERE id=?').bind(next, now, submission.id),
    env.DB.prepare(`INSERT INTO review_events (id,submission_id,staff_user_id,from_status,to_status,reason,created_at)
      VALUES (?,?,?,?,?,?,?)`).bind(randomId(), submission.id, user.id, submission.status, next, reason ? await encryptPrivate(reason, env) : null, now),
    env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
      VALUES (?,?, 'submission.status_changed','submission',?,?,?)`).bind(randomId(), user.id, submission.id, JSON.stringify({ from: submission.status, to: next }), now),
  ];
  const notification = {
    needs_information: 'more_information', approved: 'approved', declined: 'declined',
  }[next];
  if (notification) {
    const title = await decryptPrivate(submission.title, env);
    const payloadEnc = await encryptPrivate(JSON.stringify({ reference: submission.reference_code, title }), env);
    stmts.push(env.DB.prepare(`INSERT INTO email_outbox
      (id,submission_id,recipient_enc,template_key,payload_json,status,attempts,next_attempt_at,created_at,updated_at)
      VALUES (?,?,?,?,?,'queued',0,?,?,?)`)
      .bind(randomId(), submission.id, submission.contact_email_enc, notification, payloadEnc, now, now, now));
  }
  await env.DB.batch(stmts);
}

const THEME_TAG_VALUES = new Set(THEME_TAGS.map((tag) => tag.value));
const BACKGROUND_CATEGORY_VALUES = new Set(BACKGROUND_CATEGORIES.map((item) => item.value));


async function saveMatchingTags(env, user, submission, form) {
  const submittedThemes = form.getAll('themeTags').map((value) => String(value).trim());
  if (submittedThemes.length < 1 || submittedThemes.length > MATCHING_MAX_THEME_TAGS
    || new Set(submittedThemes).size !== submittedThemes.length
    || submittedThemes.some((value) => !THEME_TAG_VALUES.has(value))) {
    throw Object.assign(new Error('Choose one or more valid essay themes from the list.'), { status: 400 });
  }

  const backgroundCategory = normalizeBackgroundCategory(form.get('backgroundCategory'));
  if (!BACKGROUND_CATEGORY_VALUES.has(backgroundCategory)) {
    throw Object.assign(new Error('Choose a valid background category.'), { status: 400 });
  }

  const intendedMajor = normalizeIntendedMajor(safeText(form.get('intendedMajor'), 80, 'Intended major', { optional: true })) || null;

  // Store themes in taxonomy order so equivalent selections have one representation.
  const themeTags = THEME_TAGS.filter((tag) => submittedThemes.includes(tag.value)).map((tag) => tag.value);
  const serializedThemes = JSON.stringify(themeTags);
  const currentStoredThemes = parseThemeTags(submission.theme_tags);
  const currentThemes = JSON.stringify(THEME_TAGS
    .filter((tag) => currentStoredThemes.includes(tag.value))
    .map((tag) => tag.value));
  const normalizedMajor = intendedMajor || null;
  const changed = currentThemes !== serializedThemes
    || submission.background_category !== backgroundCategory
    || (submission.intended_major || null) !== normalizedMajor;

  if (!changed) return { changed: false };

  const now = nowIso();
  const publicEssay = await dbFirst(env.DB, 'SELECT id FROM published_essays WHERE submission_id=?', submission.id);
  const metadata = JSON.stringify({
    theme_tags: themeTags,
    background_category: backgroundCategory,
    intended_major: normalizedMajor,
  });
  const statements = [
    env.DB.prepare(`UPDATE submissions
      SET theme_tags=?,background_category=?,intended_major=?,updated_at=? WHERE id=?`)
      .bind(serializedThemes, backgroundCategory, normalizedMajor, now, submission.id),
    env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
      VALUES (?,?,'submission.matching_tags_updated','submission',?,?,?)`)
      .bind(randomId(), user.id, submission.id, metadata, now),
  ];

  if (publicEssay) {
    statements.push(env.DB.prepare(`UPDATE published_essays
      SET theme_tags=?,background_category=?,intended_major=?,embedding_status='pending',embedded_at=NULL,embedding_attempts=0,embedding_claim_token=NULL,embedding_claimed_until=NULL,updated_at=?
      WHERE id=?`)
      .bind(serializedThemes, backgroundCategory, normalizedMajor, now, publicEssay.id));
  }

  await env.DB.batch(statements);
  return { changed: true };
}

async function publishEssay(env, user, submission) {
  if (!['approved','scheduled'].includes(submission.status)) {
    throw Object.assign(new Error('Only approved or scheduled essays can be published.'), { status: 409 });
  }
  if (submission.guardian_consent_status === 'pending') {
    throw Object.assign(new Error('The additional permission check is not complete.'), { status: 409 });
  }
  const themeTags = THEME_TAGS.filter((tag) => parseThemeTags(submission.theme_tags).includes(tag.value)).map((tag) => tag.value);
  const backgroundCategory = normalizeBackgroundCategory(submission.background_category);
  if (themeTags.length < 1 || themeTags.length > MATCHING_MAX_THEME_TAGS || !BACKGROUND_CATEGORY_VALUES.has(backgroundCategory)) {
    throw Object.assign(new Error('Assign the essay matching tags before publishing.'), { status: 409 });
  }
  const serializedThemes = JSON.stringify(themeTags);
  const [title, essayText, university, country, note, publicName] = await Promise.all([
    decryptPrivate(submission.title, env), decryptPrivate(submission.essay_text, env),
    submission.university ? decryptPrivate(submission.university, env) : null,
    submission.country ? decryptPrivate(submission.country, env) : null,
    submission.contributor_note ? decryptPrivate(submission.contributor_note, env) : null,
    submission.attribution_name ? decryptPrivate(submission.attribution_name, env) : null,
  ]);
  const attribution = submission.attribution_type === 'anonymous' ? 'Anonymous' : (publicName || 'Contributor');
  const slug = `${makeSlug(title)}-${submission.id.slice(0, 6)}`;
  const existing = await dbFirst(env.DB, 'SELECT id FROM published_essays WHERE submission_id=?', submission.id);
  const essayId = existing?.id || randomId();
  const now = nowIso();
  const statements = existing ? [
    env.DB.prepare(`UPDATE published_essays SET slug=?,title=?,category=?,essay_text=?,university=?,country=?,application_year=?,
      attribution=?,contributor_note=?,visibility='published',theme_tags=?,background_category=?,intended_major=?,
      embedding_status='pending',embedded_at=NULL,embedding_attempts=0,embedding_claim_token=NULL,embedding_claimed_until=NULL,published_at=?,updated_at=? WHERE id=?`)
      .bind(slug,title,submission.category,essayText,university,country,submission.application_year,attribution,note,
        serializedThemes,backgroundCategory,normalizeIntendedMajor(submission.intended_major) || null,now,now,essayId),
  ] : [
    env.DB.prepare(`INSERT INTO published_essays
      (id,submission_id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,visibility,
       theme_tags,background_category,intended_major,embedding_attempts,embedding_claim_token,embedding_claimed_until,published_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,'published',?,?,?,0,NULL,NULL,?,?,?)`)
      .bind(essayId,submission.id,slug,title,submission.category,essayText,university,country,submission.application_year,attribution,note,
        serializedThemes,backgroundCategory,normalizeIntendedMajor(submission.intended_major) || null,now,now,now),
  ];
  statements.push(
    env.DB.prepare("UPDATE submissions SET status='published',updated_at=? WHERE id=?").bind(now,submission.id),
    env.DB.prepare(`INSERT INTO review_events (id,submission_id,staff_user_id,from_status,to_status,reason,created_at)
      VALUES (?,?,?,?,?,?,?)`).bind(randomId(),submission.id,user.id,submission.status,'published',null,now),
    env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
      VALUES (?,?,'essay.published','published_essay',?,?,?)`).bind(randomId(),user.id,essayId,JSON.stringify({slug}),now),
  );
  const payloadEnc = await encryptPrivate(JSON.stringify({ reference: submission.reference_code, title, url: `${env.PUBLIC_BASE_URL || ''}/essays/${slug}` }), env);
  statements.push(env.DB.prepare(`INSERT INTO email_outbox
    (id,submission_id,recipient_enc,template_key,payload_json,status,attempts,next_attempt_at,created_at,updated_at)
    VALUES (?,?,?,'published',?,'queued',0,?,?,?)`).bind(randomId(),submission.id,submission.contact_email_enc,payloadEnc,now,now,now));
  await env.DB.batch(statements);
  return slug;
}

async function unpublishEssay(env, user, submission) {
  const essay = await dbFirst(env.DB, "SELECT id,slug FROM published_essays WHERE submission_id=? AND visibility='published'", submission.id);
  if (!essay) throw Object.assign(new Error('This essay is not currently published.'), { status: 409 });
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare("UPDATE published_essays SET visibility='unpublished',embedding_status='pending',embedded_at=NULL,embedding_attempts=0,embedding_claim_token=NULL,embedding_claimed_until=NULL,updated_at=? WHERE id=?").bind(now,essay.id),
    env.DB.prepare("UPDATE submissions SET status='approved',updated_at=? WHERE id=?").bind(now,submission.id),
    env.DB.prepare(`INSERT INTO review_events (id,submission_id,staff_user_id,from_status,to_status,reason,created_at)
      VALUES (?,?,?,'published','approved','Unpublished by editor.',?)`).bind(randomId(),submission.id,user.id,now),
    env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
      VALUES (?,?,'essay.unpublished','published_essay',?,?,?)`).bind(randomId(),user.id,essay.id,JSON.stringify({slug:essay.slug}),now),
  ]);
  await deleteEssayVector(env, essay.id);
}

async function assignSubmission(env, user, submission, form) {
  const assignedTo = String(form.get('assignedTo') || '').trim() || null;
  if (assignedTo) {
    const reviewer = await dbFirst(env.DB, "SELECT id FROM staff_users WHERE id=? AND role='reviewer' AND is_active=1", assignedTo);
    if (!reviewer) throw Object.assign(new Error('Choose an active reviewer.'), { status: 400 });
  }
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare('UPDATE submissions SET assigned_to=?,assigned_at=?,updated_at=? WHERE id=?').bind(assignedTo,assignedTo ? now : null,now,submission.id),
    env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
      VALUES (?,?, 'submission.assigned','submission',?,?,?)`).bind(randomId(),user.id,submission.id,JSON.stringify({assigned_to:assignedTo}),now),
  ]);
}

async function adminApi(request, env, user, url) {
  const path = url.pathname;
  if (path === '/api/admin/logout' && request.method === 'POST') {
    const form = await readForm(request);
    assertCsrf(request, env, form);
    const team = new URL(env.ACCESS_TEAM_DOMAIN).origin;
    const returnTo = encodeURIComponent(siteBase(request, env));
    return redirect(`${team}/cdn-cgi/access/logout?returnTo=${returnTo}`, 303);
  }

  const subMatch = path.match(/^\/api\/admin\/submissions\/([A-Z0-9-]+)\/(note|status|publish|unpublish|assign|matching-tags|matching-retry)$/);
  if (subMatch && request.method === 'POST') {
    const [, reference, action] = subMatch;
    requireCapability(user, capabilityForAction(action));
    const form = ['note','status','assign','matching-tags'].includes(action) ? await readForm(request) : null;
    assertCsrf(request, env, form);
    const row = await dbFirst(env.DB, 'SELECT * FROM submissions WHERE reference_code=?', reference);
    if (!row || (user.role === 'reviewer' && row.assigned_to !== user.id)) return publicJson({ error: 'Submission not found.' }, 404);
    if (action === 'note') {
      await addReviewNote(env, user, row, form);
      return publicJson({ ok: true, message: 'Note saved.' });
    }
    if (action === 'status') {
      await changeStatus(env, user, row, form);
      return publicJson({ ok: true, message: `Status changed to ${String(form.get('status')).replaceAll('_',' ')}.` });
    }
    if (action === 'matching-tags') {
      const result = await saveMatchingTags(env, user, row, form);
      return publicJson({ ok: true, message: result.changed ? 'Essay matching tags saved.' : 'Essay matching tags are already up to date.' });
    }
    if (action === 'matching-retry') {
      const essay = await dbFirst(env.DB, `SELECT id FROM published_essays WHERE submission_id=? AND visibility='published'`, row.id);
      if (!essay) throw Object.assign(new Error('This submission has no published essay to re-index.'), { status: 409 });
      const now = nowIso();
      await env.DB.batch([
        env.DB.prepare(`UPDATE published_essays SET embedding_status='pending',embedding_attempts=0,embedding_claim_token=NULL,embedding_claimed_until=NULL,embedded_at=NULL,updated_at=? WHERE id=? AND visibility='published'`).bind(now,essay.id),
        env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
          VALUES (?,?,'essay.embedding_retry_requested','published_essay',?,'{}',?)`).bind(randomId(),user.id,essay.id,now),
      ]);
      return publicJson({ ok: true, message: 'The essay has been queued for another indexing attempt.' });
    }
    if (action === 'publish') {
      const slug = await publishEssay(env, user, row);
      return publicJson({ ok: true, message: 'Essay published.', url: `/essays/${slug}` });
    }
    if (action === 'unpublish') {
      await unpublishEssay(env, user, row);
      return publicJson({ ok: true, message: 'Essay unpublished.' });
    }
    if (action === 'assign') {
      await assignSubmission(env, user, row, form);
      return publicJson({ ok: true, message: 'Reviewer assignment updated.' });
    }
  }

  const guardian = path.match(/^\/api\/admin\/submissions\/([A-Z0-9-]+)\/guardian-verify$/);
  if (guardian && request.method === 'POST') {
    requireCapability(user, 'guardian:verify');
    const form = await readForm(request);
    assertCsrf(request, env, form);
    const reason = safeText(form.get('reason'), 500, 'Verification note', { min: 10 });
    if (form.get('confirmation') !== 'verified') throw Object.assign(new Error('Confirm that the additional permission check has been completed.'), { status: 400 });
    const row = await dbFirst(env.DB, 'SELECT id,guardian_consent_status FROM submissions WHERE reference_code=?', guardian[1]);
    if (!row) return publicJson({ error: 'Submission not found.' }, 404);
    if (row.guardian_consent_status !== 'pending') throw Object.assign(new Error('This submission is not awaiting an additional permission check.'), { status: 409 });
    const now = nowIso();
    await env.DB.batch([
      env.DB.prepare("UPDATE submissions SET guardian_consent_status='verified',updated_at=? WHERE id=?").bind(now,row.id),
      env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
        VALUES (?,?,'submission.guardian_permission_verified','submission',?,?,?)`).bind(randomId(),user.id,row.id,JSON.stringify({reason}),now),
    ]);
    return publicJson({ ok: true, message: 'Additional permission check recorded.' });
  }

  if (path === '/api/admin/team' && request.method === 'POST') {
    requireCapability(user, 'team:manage');
    const form = await readForm(request);
    assertCsrf(request, env, form);
    const email = safeText(form.get('email'),254,'Email',{min:5}).toLowerCase();
    const displayName = safeText(form.get('displayName'),100,'Display name',{min:2});
    const role = String(form.get('role') || 'reviewer');
    if (!isEmail(email)) throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
    if (!['administrator','editor','reviewer'].includes(role)) throw Object.assign(new Error('Invalid role.'), { status: 400 });
    const now = nowIso();
    try {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO staff_users (id,email,display_name,role,is_active,created_at,updated_at)
          VALUES (?,?,?, ?,1,?,?)`).bind(randomId(),email,displayName,role,now,now),
        env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,metadata_json,created_at)
          VALUES (?,?,'staff.created','staff_user',?,?)`).bind(randomId(),user.id,JSON.stringify({email,role}),now),
      ]);
    } catch (error) {
      if (/unique|constraint/i.test(String(error.message))) throw Object.assign(new Error('A staff account with that email already exists.'), { status: 409 });
      throw error;
    }
    return publicJson({ ok: true, message: `Created ${role} access for ${email}. Add this email to the Cloudflare Access allow policy as well.` }, 201);
  }

  const teamUpdate = path.match(/^\/api\/admin\/team\/([A-Fa-f0-9-]+)$/);
  if (teamUpdate && request.method === 'POST') {
    requireCapability(user, 'team:manage');
    const form = await readForm(request);
    assertCsrf(request, env, form);
    const targetId = teamUpdate[1];
    if (targetId === user.id) throw Object.assign(new Error('You cannot change your own role or deactivate your own account.'), { status: 409 });
    const role = String(form.get('role') || '');
    const isActive = String(form.get('isActive') || '') === '1' ? 1 : 0;
    if (!['administrator','editor','reviewer'].includes(role)) throw Object.assign(new Error('Invalid role.'), { status: 400 });
    const target = await dbFirst(env.DB, 'SELECT id FROM staff_users WHERE id=?', targetId);
    if (!target) return publicJson({ error: 'Staff account not found.' }, 404);
    const now = nowIso();
    try {
      await env.DB.batch([
        env.DB.prepare('UPDATE staff_users SET role=?,is_active=?,updated_at=? WHERE id=?').bind(role,isActive,now,targetId),
        env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
          VALUES (?,?,'staff.updated','staff_user',?,?,?)`).bind(randomId(),user.id,targetId,JSON.stringify({role,is_active:isActive}),now),
      ]);
    } catch (error) {
      if (/last administrator|At least one active administrator/i.test(String(error.message))) {
        throw Object.assign(new Error('At least one active administrator must remain.'), { status: 409 });
      }
      throw error;
    }
    return publicJson({ ok: true, message: 'Staff account updated.' });
  }

  const removalUpdate = path.match(/^\/api\/admin\/removals\/([A-Fa-f0-9-]+)$/);
  if (removalUpdate && request.method === 'POST') {
    requireCapability(user, 'status:update');
    const form = await readForm(request);
    assertCsrf(request, env, form);
    const status = String(form.get('status') || '');
    if (!['reviewing','completed','declined'].includes(status)) throw Object.assign(new Error('Invalid removal-request status.'), { status: 400 });
    const row = await dbFirst(env.DB, 'SELECT * FROM removal_requests WHERE id=?', removalUpdate[1]);
    if (!row) return publicJson({ error: 'Removal request not found.' }, 404);
    const now = nowIso();
    const statements = [
      env.DB.prepare('UPDATE removal_requests SET status=?,updated_at=? WHERE id=?').bind(status,now,row.id),
      env.DB.prepare(`INSERT INTO audit_events (id,staff_user_id,action,entity_type,entity_id,metadata_json,created_at)
        VALUES (?,?,'removal_request.updated','removal_request',?,?,?)`).bind(randomId(),user.id,row.id,JSON.stringify({status}),now),
    ];
    if (status === 'completed' && row.essay_id) {
      statements.push(env.DB.prepare("UPDATE published_essays SET visibility='unpublished',embedding_status='pending',embedded_at=NULL,embedding_attempts=0,embedding_claim_token=NULL,embedding_claimed_until=NULL,updated_at=? WHERE id=?").bind(now,row.essay_id));
      if (row.submission_id) statements.push(env.DB.prepare("UPDATE submissions SET status='withdrawn',updated_at=? WHERE id=?").bind(now,row.submission_id));
    } else if (status === 'declined' && row.submission_id) {
      // Restore the normal published state only when no other open removal
      // request exists for the same submission.
      statements.push(env.DB.prepare(`UPDATE submissions SET status='published',updated_at=?
        WHERE id=? AND status='removal_requested'
        AND NOT EXISTS (SELECT 1 FROM removal_requests WHERE submission_id=? AND id<>? AND status IN ('received','reviewing'))`)
        .bind(now,row.submission_id,row.submission_id,row.id));
    }
    await env.DB.batch(statements);
    if (status === 'completed' && row.essay_id) await deleteEssayVector(env, row.essay_id);
    return publicJson({ ok: true, message: status === 'completed' ? 'Request completed; linked essay is no longer public.' : 'Removal request updated.' });
  }

  return publicJson({ error: 'Not found.' }, 404);
}

async function adminPage(request, env, user, url) {
  const path = url.pathname;
  if (path === '/admin' || path === '/admin/') return dashboard(request, env, user);
  if (path === '/admin/login') return redirect('/admin', 303);
  const detail = path.match(/^\/admin\/submissions\/([A-Z0-9-]+)$/);
  if (detail) {
    requireCapability(user, 'submission:read');
    return submissionDetail(request, env, user, detail[1]);
  }
  const csrf = newCsrfCookie();
  if (path === '/admin/team') {
    requireCapability(user, 'team:manage');
    const users = await dbAll(env.DB, 'SELECT id,email,display_name,role,is_active,created_at FROM staff_users ORDER BY created_at');
    return htmlResponse(renderAdminTeam({ user, users, csrf: csrf.token, accessManaged: true, preview: false }),200,{'cache-control':'no-store','set-cookie':csrf.cookie});
  }
  if (path === '/admin/removals') {
    requireCapability(user, 'status:update');
    const rows = await dbAll(env.DB, `SELECT r.id,r.requester_email_enc,r.message,r.status,r.created_at,p.title AS essay_title
      FROM removal_requests r LEFT JOIN published_essays p ON p.id=r.essay_id ORDER BY r.created_at DESC LIMIT 100`);
    const requests = await Promise.all(rows.map(async row => ({ ...row,
      requester_email: await decryptPrivate(row.requester_email_enc, env), message: await decryptPrivate(row.message, env),
    })));
    return htmlResponse(renderAdminRemovals({user,requests,csrf:csrf.token,preview:false}),200,{'cache-control':'no-store','set-cookie':csrf.cookie});
  }
  if (path === '/admin/audit') {
    requireCapability(user, 'audit:read');
    const events = await dbAll(env.DB, `SELECT a.*,u.display_name FROM audit_events a LEFT JOIN staff_users u ON u.id=a.staff_user_id ORDER BY a.created_at DESC LIMIT 250`);
    return htmlResponse(renderAdminAudit({user,events,preview:false}),200,{'cache-control':'no-store','set-cookie':csrf.cookie});
  }
  if (path === '/admin/messages') {
    requireCapability(user, 'team:manage');
    const rows = await dbAll(env.DB, 'SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 250');
    const messages = await Promise.all(rows.map(async row => ({...row,email:await decryptPrivate(row.sender_email_enc,env),message:await decryptPrivate(row.message,env)})));
    return htmlResponse(renderAdminMessages({user,messages,preview:false}),200,{'cache-control':'no-store','set-cookie':csrf.cookie});
  }
  if (path === '/admin/email') {
    requireCapability(user, 'team:manage');
    const rows = await dbAll(env.DB, 'SELECT id,template_key,status,last_error_code,payload_json,created_at FROM email_outbox ORDER BY created_at DESC LIMIT 250');
    const events = await Promise.all(rows.map(async row => ({...row,payload_json:await decryptPrivate(row.payload_json,env)})));
    return htmlResponse(renderAdminEmail({user,events,preview:false,providerConfigured:Boolean(env.RESEND_API_KEY&&env.EMAIL_FROM)}),200,{'cache-control':'no-store','set-cookie':csrf.cookie});
  }
  return errorResponse('We could not find that page.', 404);
}

export function emailMarkup(templateKey, payload) {
  const title = escapeHtml(payload.title || 'your essay');
  const reference = escapeHtml(payload.reference || '');
  const url = payload.url ? `<p><a href="${escapeHtml(payload.url)}">Read the published essay</a></p>` : '';
  const content = {
    submission_received: [`Your essay was received`, `<p>Thank you for sharing <strong>${title}</strong> with The Essay Shelf.</p><p>Your reference is <strong>${reference}</strong>. The TES team will review your submission. It is not approved or published yet.</p>`],
    more_information: [`A question about your essay`, `<p>The TES team needs a little more information about <strong>${title}</strong>.</p><p>Please reply to this email and include your reference: <strong>${reference}</strong>.</p>`],
    approved: [`Your essay has been approved`, `<p>Your essay <strong>${title}</strong> has been approved for publication. It is not public until it is published by an editor.</p><p>Reference: ${reference}</p>`],
    declined: [`An update about your submission`, `<p>Thank you for allowing us to read <strong>${title}</strong>. We are not moving forward with publication at this time.</p><p>Reference: ${reference}</p>`],
    published: [`Your essay is now on the shelf`, `<p>Your essay <strong>${title}</strong> has been published by The Essay Shelf.</p>${url}<p>Reference: ${reference}</p>`],
  }[templateKey] || ['An update from The Essay Shelf', `<p>There is an update about your submission. Reference: ${reference}</p>`];
  const plainText = {
    submission_received: `Thank you for sharing ${payload.title || 'your essay'} with The Essay Shelf.\n\nYour reference is ${payload.reference || ''}. The TES team will review your submission. It is not approved or published yet.`,
    more_information: `The TES team needs a little more information about ${payload.title || 'your essay'}. Please reply to this email and include your reference: ${payload.reference || ''}.`,
    approved: `${payload.title || 'Your essay'} has been approved for publication. It is not public until an editor publishes it. Reference: ${payload.reference || ''}.`,
    declined: `Thank you for allowing us to read ${payload.title || 'your essay'}. We are not moving forward with publication at this time. Reference: ${payload.reference || ''}.`,
    published: `${payload.title || 'Your essay'} has been published by The Essay Shelf.\n\n${payload.url || ''}\n\nReference: ${payload.reference || ''}.`,
  }[templateKey] || `There is an update about your essay. Reference: ${payload.reference || ''}.`;
  return {
    subject: `${content[0]} · The Essay Shelf`,
    html: `<div style="font:16px/1.6 Georgia,serif;color:#282b30;max-width:580px;margin:0 auto;padding:28px;background:#faf8f2"><p style="font:700 12px/1.2 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#58718b">THE ESSAY SHELF</p><h1 style="font:normal 30px/1.2 Georgia,serif">${content[0]}</h1>${content[1]}<p style="font:14px/1.5 system-ui,sans-serif;color:#62666b;margin-top:32px">Inspired by their stories.</p><p style="font:12px/1.5 system-ui,sans-serif;color:#777">You are receiving this message because you submitted an essay to The Essay Shelf.</p></div>`,
    text: `${content[0]}\n\n${plainText}\n\nThe Essay Shelf`,
  };
}

export async function drainOutbox(env, { limit = 10, fetcher = fetch } = {}) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM || !env.DATA_ENCRYPTION_KEY) return { processed: 0, skipped: true };
  let processed = 0;
  const now = nowIso();
  const rows = await dbAll(env.DB, `SELECT id FROM email_outbox
    WHERE (status='queued' AND next_attempt_at<=?) OR (status='sending' AND locked_until<?)
    ORDER BY created_at LIMIT ?`, now, now, Math.max(1, Math.min(25, limit)));
  for (const candidate of rows) {
    const lockUntil = new Date(Date.now() + 2 * 60_000).toISOString();
    const claimed = await dbRun(env.DB, `UPDATE email_outbox SET status='sending',attempts=attempts+1,locked_until=?,updated_at=?
      WHERE id=? AND ((status='queued' AND next_attempt_at<=?) OR (status='sending' AND locked_until<?))`,
      lockUntil, nowIso(), candidate.id, nowIso(), nowIso());
    if (Number(claimed.meta?.changes || 0) !== 1) continue;
    const row = await dbFirst(env.DB, 'SELECT * FROM email_outbox WHERE id=?', candidate.id);
    if (!row) continue;
    try {
      const [to, payloadJson] = await Promise.all([
        decryptPrivate(row.recipient_enc, env), decryptPrivate(row.payload_json, env),
      ]);
      const payload = JSON.parse(payloadJson);
      const message = emailMarkup(row.template_key, payload);
      const sendResponse = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          'content-type': 'application/json',
          'idempotency-key': `tes-outbox-${row.id}`,
        },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject: message.subject, html: message.html, text: message.text,
          ...(env.EMAIL_REPLY_TO ? { reply_to: env.EMAIL_REPLY_TO } : {}) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!sendResponse.ok) {
        const status = sendResponse.status;
        const retryable = status === 408 || status === 429 || status >= 500;
        throw Object.assign(new Error('Email provider rejected the request.'), { status, retryable });
      }
      await dbRun(env.DB, `UPDATE email_outbox SET status='sent',sent_at=?,locked_until=NULL,last_error_code=NULL,updated_at=? WHERE id=?`, nowIso(), nowIso(), row.id);
    } catch (error) {
      const attempts = Number(row.attempts || 1);
      const retryable = error.retryable !== false && attempts < 8;
      const backoffMinutes = Math.min(360, 2 ** Math.min(attempts, 8));
      const next = new Date(Date.now() + backoffMinutes * 60_000).toISOString();
      const code = Number.isInteger(error.status) ? `provider_${error.status}` : 'delivery_error';
      await dbRun(env.DB, `UPDATE email_outbox SET status=?,locked_until=NULL,next_attempt_at=?,last_error_code=?,updated_at=? WHERE id=?`,
        retryable ? 'queued' : 'failed', next, code, nowIso(), row.id);
    }
    processed += 1;
  }
  return { processed, skipped: false };
}

async function publicRoute(request, env, url, ctx) {
  const path = url.pathname;
  const baseUrl = siteBase(request, env);
  const showMatching = request.method === 'GET'
    && !['/healthz','/robots.txt','/sitemap.xml'].includes(path)
    && await isMatchingFeatureEnabled(env.DB)
    && Boolean(env.AI && env.ESSAY_VECTORS && env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
  if (request.method === 'GET' && path === '/healthz') {
    const result = await dbFirst(env.DB, 'SELECT 1 AS ok');
    return jsonResponse({ ok: result?.ok === 1, service: 'the-essay-shelf', status: 'ready' }, result?.ok === 1 ? 200 : 503, { 'cache-control': 'no-store' });
  }
  if (request.method === 'GET' && path === '/robots.txt') {
    const indexable = env.PUBLIC_INDEXING_ENABLED === 'true';
    const body = indexable
      ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api\nSitemap: ${baseUrl}/sitemap.xml\n`
      : 'User-agent: *\nDisallow: /\n';
    return new Response(body, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': indexable ? 'public,max-age=3600' : 'no-store',
        ...(indexable ? {} : { 'x-robots-tag': 'noindex, nofollow, noarchive' }),
      },
    });
  }
  if (request.method === 'GET' && path === '/sitemap.xml') {
    const indexable = env.PUBLIC_INDEXING_ENABLED === 'true';
    const rows = indexable
      ? await dbAll(env.DB, "SELECT slug,published_at FROM published_essays WHERE visibility='published' ORDER BY published_at DESC LIMIT 5000")
      : [];
    const fixed = indexable ? ['/', '/essays', ...SITE_PAGES.map(page => `/${page}`)] : [];
    const urls = [
      ...fixed.map(pathname => `<url><loc>${escapeHtml(baseUrl + pathname)}</loc></url>`),
      ...rows.map(row => `<url><loc>${escapeHtml(`${baseUrl}/essays/${encodeURIComponent(row.slug)}`)}</loc>${row.published_at ? `<lastmod>${new Date(row.published_at).toISOString().slice(0,10)}</lastmod>` : ''}</url>`),
    ].join('');
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, {
      headers: {
        'content-type': 'application/xml; charset=utf-8',
        'cache-control': indexable ? 'public,max-age=3600' : 'no-store',
        ...(indexable ? {} : { 'x-robots-tag': 'noindex, nofollow, noarchive' }),
      },
    });
  }
  if (request.method === 'GET' && path === '/match') {
    const enabled = await isMatchingFeatureEnabled(env.DB)
      && Boolean(env.AI && env.ESSAY_VECTORS && env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
    return htmlResponse(renderMatching({
      enabled, turnstileSiteKey: env.TURNSTILE_SITE_KEY || '', baseUrl, preview: false,
    }), 200, { 'cache-control': 'no-store' });
  }
  if (request.method === 'GET' && path === '/') {
    const results = await listPublished(env.DB, { page: 1, pageSize: 3 });
    return htmlResponse(renderHome(results.rows, { baseUrl, preview: false, showMatching }), 200, { 'cache-control': 'public,max-age=60' });
  }
  if (request.method === 'GET' && path === '/essays') {
    const query = {
      q: (url.searchParams.get('q') || '').slice(0, 100),
      category: (url.searchParams.get('category') || '').slice(0, 80),
      university: (url.searchParams.get('university') || '').slice(0, 140),
      country: (url.searchParams.get('country') || '').slice(0, 90),
      year: (url.searchParams.get('year') || '').slice(0, 4),
      page: Number(url.searchParams.get('page') || 1),
    };
    const [results, filters] = await Promise.all([listPublished(env.DB, { ...query, pageSize: 9 }), getFilters(env.DB)]);
    return htmlResponse(renderBrowse({ results, filters, query, baseUrl, preview: false, showMatching }), 200, { 'cache-control': 'public,max-age=30' });
  }
  if (request.method === 'GET' && path.startsWith('/essays/')) {
    const slug = decodeURIComponent(path.slice('/essays/'.length));
    const essay = await dbFirst(env.DB, `SELECT id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,published_at
      FROM published_essays WHERE slug=? AND visibility='published'`, slug);
    if (!essay) return errorResponse('That essay is not available.', 404);
    const related = await dbAll(env.DB, `SELECT id,slug,title,category,university,country,application_year,attribution,contributor_note,
      substr(essay_text,1,320) AS excerpt,published_at FROM published_essays
      WHERE visibility='published' AND category=? AND id<>? ORDER BY published_at DESC LIMIT 3`, essay.category, essay.id);
    const turnstileSiteKey = env.TURNSTILE_SITE_KEY || '';
    const turnstileEnabled = Boolean(turnstileSiteKey && env.TURNSTILE_SECRET_KEY);
    return htmlResponse(renderEssay(essay, related, {
      baseUrl, preview: false, turnstileSiteKey, turnstileEnabled, showMatching,
    }), 200, { 'cache-control': 'no-store' });
  }
  if (request.method === 'GET' && path === '/contribute') {
    return htmlResponse(renderContribute({
      idempotencyKey: randomToken(24), turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
      submissionEnabled: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
      baseUrl, uploadsEnabled: false, preview: false, showMatching,
    }), 200, { 'cache-control': 'no-store' });
  }
  if (request.method === 'POST' && path === '/api/match') return createMatchingRequest(request, env);
  if (request.method === 'POST' && path === '/api/submissions') return createSubmission(request, env, ctx);
  if (request.method === 'POST' && path === '/api/contact') return createContact(request, env);
  if (request.method === 'POST' && path === '/api/removal-requests') return createRemovalRequest(request, env);
  if (request.method === 'GET' && SITE_PAGES.includes(path.slice(1))) {
    const key = path.slice(1);
    const turnstileSiteKey = env.TURNSTILE_SITE_KEY || '';
    const turnstileEnabled = Boolean(turnstileSiteKey && env.TURNSTILE_SECRET_KEY);
    return htmlResponse(renderInfoPage(key, {
      baseUrl, preview: false, uploadsEnabled: false, turnstileSiteKey, turnstileEnabled, showMatching,
    }), 200, { 'cache-control': key === 'contact' ? 'no-store' : 'public,max-age=300' });
  }
  return null;
}

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === 'HEAD') {
    const getRequest = new Request(request.url, { method: 'GET', headers: request.headers });
    const response = await handleRequest(getRequest, env, ctx);
    return new Response(null, { status: response.status, headers: response.headers });
  }
  if (path.startsWith('/admin') || path.startsWith('/api/admin/')) {
    const user = await ensureStaff(request, env);
    if (path.startsWith('/api/admin/')) return adminApi(request, env, user, url);
    if (request.method !== 'GET') return errorResponse('Method not allowed.', 405);
    return adminPage(request, env, user, url);
  }
  const response = await publicRoute(request, env, url, ctx);
  if (response) return response;
  if (env.ASSETS) return env.ASSETS.fetch(request);
  return errorResponse('We could not find that page.', 404);
}

export default {
  async fetch(request, env, ctx) {
    // The Astro proxy overwrites this with its request-local nonce; direct
    // Worker tests and local direct invocation generate a fresh nonce here.
    const nonce = createCspNonce();
    try {
      const response = await handleRequest(request, env, ctx);
      return await responseWithSecurity(response, request, env, nonce);
    } catch (error) {
      const status = Number(error?.status) || 500;
      if (status >= 500) console.error(`[TES Worker] ${new URL(request.url).pathname}: ${error?.name || 'Error'}`);
      const response = new URL(request.url).pathname.startsWith('/api/')
        ? publicJson({ error: status >= 500 ? 'An unexpected error occurred. Please try again.' : error.message }, status)
        : errorResponse(status >= 500 ? 'An unexpected error occurred. Please try again.' : error.message, status);
      return await responseWithSecurity(response, request, env, nonce);
    }
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      await dbRun(env.DB, "DELETE FROM rate_limit_events WHERE created_at < ?", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
      await dbRun(env.DB, "DELETE FROM idempotency_records WHERE created_at < ?", new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString());
      await drainOutbox(env);
      if (env.ESSAY_EMBEDDING_ENABLED === 'true' && env.AI && env.ESSAY_VECTORS) {
        await processEmbeddingQueue(env);
      }
    })());
  },
};
