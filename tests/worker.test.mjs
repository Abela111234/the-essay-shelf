import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import worker, { drainOutbox, emailMarkup } from '../worker/index.mjs';
import { decryptPrivate, encryptPrivate } from '../worker/crypto.mjs';
import { verifyAccessJwt } from '../worker/access.mjs';
import { processEmbeddingQueue } from '../worker/matching.mjs';
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const ORIGIN = 'https://tes.test';
const initialMigration = await readFile(new URL('../database/cloudflare/migrations/0001_initial.sql', import.meta.url), 'utf8');
const matchingMetadataMigration = await readFile(new URL('../database/cloudflare/migrations/0002_essay_matching_metadata.sql', import.meta.url), 'utf8');
const embeddingAttemptsMigration = await readFile(new URL('../database/cloudflare/migrations/0003_embedding_attempts.sql', import.meta.url), 'utf8');

class TestStatement {
  constructor(db, sql, values = []) { this.db = db; this.sql = sql; this.values = values; }
  bind(...values) { return new TestStatement(this.db, this.sql, values); }
  async first() { return this.db.sqlite.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return { results: this.db.sqlite.prepare(this.sql).all(...this.values) }; }
  async run() {
    const result = this.db.sqlite.prepare(this.sql).run(...this.values);
    return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid || 0) } };
  }
}
class TestD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec('PRAGMA foreign_keys=ON');
    this.sqlite.exec(initialMigration);
    this.sqlite.exec(matchingMetadataMigration);
    this.sqlite.exec(embeddingAttemptsMigration);
  }
  prepare(sql) { return new TestStatement(this, sql); }
  async batch(statements) {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const output = [];
      for (const statement of statements) output.push(await statement.run());
      this.sqlite.exec('COMMIT');
      return output;
    } catch (error) {
      this.sqlite.exec('ROLLBACK');
      throw error;
    }
  }
  close() { this.sqlite.close(); }
}

test('essay matching migration preserves NULL metadata for existing essays and defaults new projections to pending', () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec('PRAGMA foreign_keys=ON');
    sqlite.exec(initialMigration);
    const originalTables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row => row.name);
    const originalColumns = new Map(originalTables.map(table => [table, sqlite.prepare(`PRAGMA table_info("${table}")`).all().map(column => column.name)]));
    const now = new Date().toISOString();
    sqlite.prepare(`INSERT INTO submissions
      (id,reference_code,status,title,category,essay_text,attribution_type,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,idempotency_key,created_at,updated_at)
      VALUES (?,?, 'published',?,'Personal statement','private source text','anonymous','encrypted','hash','v1','consent',?,?,?,?)`)
      .run('legacy-submission','LEGACY-1','Legacy essay title',now,'legacy-idempotency-key',now,now);
    sqlite.prepare(`INSERT INTO published_essays
      (id,submission_id,slug,title,category,essay_text,attribution,visibility,published_at,created_at,updated_at)
      VALUES (?,?,? ,?,'Personal statement','public essay text','Anonymous','published',?,?,?)`)
      .run('legacy-essay','legacy-submission','legacy-essay','Legacy essay title',now,now,now);

    sqlite.exec(matchingMetadataMigration);
    const legacy = sqlite.prepare(`SELECT theme_tags,background_category,intended_major,embedding_status,embedded_at
      FROM published_essays WHERE id='legacy-essay'`).get();
    assert.deepEqual(Object.values(legacy), [null,null,null,null,null]);
    const legacySubmission = sqlite.prepare(`SELECT theme_tags,background_category,intended_major
      FROM submissions WHERE id='legacy-submission'`).get();
    assert.deepEqual(Object.values(legacySubmission), [null,null,null]);

    sqlite.prepare(`INSERT INTO submissions
      (id,reference_code,title,category,essay_text,attribution_type,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,idempotency_key,created_at,updated_at)
      VALUES (?,?,?,'Personal statement','new private source text','anonymous','encrypted','hash','v1','consent',?,?,?,?)`)
      .run('new-submission','NEW-1','New essay title',now,'new-idempotency-key',now,now);
    sqlite.prepare(`INSERT INTO published_essays
      (id,submission_id,slug,title,category,essay_text,attribution,created_at,updated_at)
      VALUES (?,?,?,?,'Personal statement','new public essay text','Anonymous',?,?)`)
      .run('new-essay','new-submission','new-essay','New essay title',now,now);
    assert.equal(sqlite.prepare(`SELECT embedding_status FROM published_essays WHERE id='new-essay'`).get().embedding_status,'pending');

    const migratedTables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row => row.name);
    assert.deepEqual(migratedTables, originalTables, 'the migration must not introduce any table for reader input or otherwise');
    const additions = new Map(migratedTables.map(table => {
      const after = sqlite.prepare(`PRAGMA table_info("${table}")`).all().map(column => column.name);
      return [table, after.filter(column => !originalColumns.get(table).includes(column))];
    }));
    assert.deepEqual(additions.get('submissions'), ['theme_tags','background_category','intended_major']);
    assert.deepEqual(additions.get('published_essays'), ['theme_tags','background_category','intended_major','embedding_status','embedded_at']);
    for (const [table, columns] of additions) {
      if (!['submissions','published_essays'].includes(table)) assert.deepEqual(columns, [], `unexpected columns added to ${table}`);
    }
  } finally {
    sqlite.close();
  }
});

function makeEnv(DB, overrides = {}) {
  return {
    DB,
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 41).toString('base64'),
    EMAIL_HASH_KEY: 'tes-test-email-hash-secret-with-more-than-thirty-two-characters',
    PUBLIC_BASE_URL: ORIGIN,
    PUBLIC_INDEXING_ENABLED: 'true',
    ACCESS_TEAM_DOMAIN: 'https://tes-team.cloudflareaccess.com',
    ACCESS_AUD: 'tes-access-audience',
    TURNSTILE_SITE_KEY: 'test-site-key',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    EMAIL_FROM: 'The Essay Shelf <hello@tes.test>',
    ...overrides,
  };
}

const originalFetch = globalThis.fetch;
let siteverifyCalls = 0;
let d1;
let env;

beforeEach(() => {
  d1 = new TestD1();
  env = makeEnv(d1);
  siteverifyCalls = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('/turnstile/v0/siteverify')) {
      siteverifyCalls += 1;
      const params = new URLSearchParams(init.body);
      assert.equal(params.get('secret'), env.TURNSTILE_SECRET_KEY);
      const actions = {
        'test-turnstile-token': 'tes_contribute',
        'test-turnstile-match-token': 'tes_match',
        'test-turnstile-contact-token': 'tes_contact',
        'test-turnstile-removal-token': 'tes_removal',
      };
      return Response.json({
        success: params.get('response') !== 'bad-turnstile-token',
        hostname: 'tes.test',
        action: actions[params.get('response')] || 'tes_contribute',
      });
    }
    if (String(url).includes('/cdn-cgi/access/certs')) return Response.json({ keys: [] });
    if (String(url).startsWith('https://api.resend.com')) return Response.json({ id: 'email_test_1' });
    throw new Error(`Unexpected fetch in test: ${url}`);
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  d1?.close();
});

function formRequest(path, form, { method = 'POST', headers = {} } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: { origin: ORIGIN, ...headers },
    body: form,
  });
}

function submissionForm({ key = 'tes-idempotency-key-0000000001', essay = 'A careful essay about finding a voice in a new school. '.repeat(4) } = {}) {
  const form = new FormData();
  form.set('contactEmail', 'contributor@example.test');
  form.set('title', 'Learning to speak up');
  form.set('category', 'Personal statement');
  form.set('essayText', essay);
  form.set('university', 'Example University');
  form.set('country', 'Ethiopia');
  form.set('applicationYear', '2027');
  form.set('applicationPrompt', 'Tell us about yourself.');
  form.set('contributorNote', 'I hope this helps another student.');
  form.set('attributionType', 'anonymous');
  form.set('ageGroup', 'adult');
  form.set('consent', 'yes');
  form.set('thirdPartyCheck', 'yes');
  form.set('consentVersion', 'tes-contributor-permission-v1');
  form.set('idempotencyKey', key);
  form.set('cf-turnstile-response', 'test-turnstile-token');
  form.set('website', '');
  return form;
}

async function fetchWorker(path, init = {}) {
  const request = new Request(`${ORIGIN}${path}`, init);
  return worker.fetch(request, env, { waitUntil() {} });
}

test('Cloudflare D1 migration creates the complete schema and protects the final administrator', async () => {
  const tables = d1.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name);
  for (const name of ['staff_users','submissions','published_essays','review_notes','review_events','audit_events','email_outbox','removal_requests','idempotency_records','rate_limit_events']) {
    assert.ok(tables.includes(name), `missing table ${name}`);
  }
  const now = new Date().toISOString();
  d1.sqlite.prepare("INSERT INTO staff_users (id,email,display_name,role,is_active,created_at,updated_at) VALUES ('admin-1','admin@tes.test','Admin','administrator',1,?,?)").run(now, now);
  assert.throws(() => d1.sqlite.prepare("UPDATE staff_users SET is_active=0 WHERE id='admin-1'").run(), /At least one active administrator/);
});

test('Worker serves production-rendered public pages without local preview labels', async () => {
  const response = await fetchWorker('/');
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Some stories deserve/);
  assert.match(html, /canonical/);
  assert.doesNotMatch(html, /Local preview/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const csp = response.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
  const nonce = csp.match(/script-src[^;]*'nonce-([^']+)'/)?.[1];
  assert.ok(nonce, 'Worker CSP must include a fresh per-response nonce.');
  assert.ok(html.includes(`<script type="application/ld+json" nonce="${nonce}">`), "JSON-LD script nonce must match the response CSP nonce.");
});


test('published essay filters use bound values and cannot be bypassed with SQL syntax', async () => {
  const now = new Date().toISOString();
  const examples = [
    { id: 'essay-filter-1', submission: 'submission-filter-1', slug: 'filtered-example-university', title: 'Essay from Example University', university: 'Example University' },
    { id: 'essay-filter-2', submission: 'submission-filter-2', slug: 'filtered-another-college', title: 'Essay from Another College', university: 'Another College' },
  ];
  for (const [index, item] of examples.entries()) {
    d1.sqlite.prepare(`INSERT INTO submissions
      (id,reference_code,status,title,category,essay_text,attribution_type,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,idempotency_key,created_at,updated_at)
      VALUES (?,?, 'published',?,'Personal statement','Private source text.','anonymous','encrypted','hash','v1','sample',?,?,?,?)`)
      .run(item.submission, `FILTER-${index}`, item.title, now, `filter-key-${index}`, now, now);
    d1.sqlite.prepare(`INSERT INTO published_essays
      (id,submission_id,slug,title,category,essay_text,university,country,application_year,attribution,visibility,published_at,created_at,updated_at)
      VALUES (?,?,?,?,?,'A public example essay.',?,'Ethiopia',2027,'Anonymous','published',?,?,?)`)
      .run(item.id, item.submission, item.slug, item.title, 'Personal statement', item.university, now, now, now);
  }

  const exact = await fetchWorker('/essays?university=Example%20University');
  const exactHtml = await exact.text();
  assert.equal(exact.status, 200);
  assert.match(exactHtml, /Essay from Example University/);
  assert.doesNotMatch(exactHtml, /Essay from Another College/);

  const injected = await fetchWorker('/essays?university=%27%20OR%201%3D1--');
  const injectedHtml = await injected.text();
  assert.equal(injected.status, 200);
  assert.doesNotMatch(injectedHtml, /Essay from Example University|Essay from Another College/);
  assert.match(injectedHtml, /No stories found/);
});

test('local Wrangler-style HTTP origins use their own canonical host and avoid HTTPS upgrade in development', async () => {
  const localEnv = { ...env, PUBLIC_BASE_URL: 'https://YOUR_DOMAIN' };
  const response = await worker.fetch(new Request('http://127.0.0.1:8787/'), localEnv, { waitUntil() {} });
  const html = await response.text();
  assert.match(html, /href="http:\/\/127\.0\.0\.1:8787\/"/);
  assert.doesNotMatch(response.headers.get('content-security-policy'), /upgrade-insecure-requests/);
  assert.equal(response.headers.get('strict-transport-security'), null);
});

test('staging robots and sitemap prevent indexing and expose no public catalogue', async () => {
  const stagingEnv = makeEnv(d1, { PUBLIC_INDEXING_ENABLED: 'false' });
  const robots = await worker.fetch(new Request(`${ORIGIN}/robots.txt`), stagingEnv, { waitUntil() {} });
  assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
  assert.equal(robots.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  const sitemap = await worker.fetch(new Request(`${ORIGIN}/sitemap.xml`), stagingEnv, { waitUntil() {} });
  const xml = await sitemap.text();
  assert.doesNotMatch(xml, /<loc>/);
  assert.equal(sitemap.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
});

test('Worker health, robots and sitemap endpoints respond correctly', async () => {
  const health = await fetchWorker('/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, service: 'the-essay-shelf', status: 'ready' });
  const robots = await fetchWorker('/robots.txt');
  assert.match(await robots.text(), /Disallow: \/admin/);
  const sitemap = await fetchWorker('/sitemap.xml');
  assert.match(await sitemap.text(), /https:\/\/tes\.test/);
});

test('production contribution page is text-only and displays Turnstile', async () => {
  const response = await fetchWorker('/contribute');
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /data-sitekey="test-site-key"/);
  assert.match(html, /data-action="tes_contribute"/);
  assert.doesNotMatch(html, /name="originalFile"/);
  assert.match(html, /paste your essay text directly/);
  assert.doesNotMatch(html, /Local preview/);
});

test('production contribution form is disabled when required Turnstile keys are missing', async () => {
  const unconfigured = makeEnv(d1, { TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '' });
  const response = await worker.fetch(new Request(`${ORIGIN}/contribute`), unconfigured, { waitUntil() {} });
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Online submissions are temporarily unavailable/);
  assert.match(html, /disabled aria-disabled="true"/);
  assert.doesNotMatch(html, /data-sitekey=/);
});

test('text submission is encrypted, private and idempotent across ambiguous retries', async () => {
  const key = 'tes-idempotency-key-0000000002';
  const first = await worker.fetch(formRequest('/api/submissions', submissionForm({ key })), env, { waitUntil() {} });
  assert.equal(first.status, 201);
  const receipt = await first.json();
  assert.match(receipt.reference, /^TES-/);
  assert.equal(siteverifyCalls, 1);
  const row = d1.sqlite.prepare('SELECT * FROM submissions WHERE idempotency_key=?').get(key);
  assert.ok(row);
  assert.notEqual(row.title, 'Learning to speak up');
  assert.notEqual(row.essay_text, submissionForm().get('essayText'));
  assert.doesNotMatch(row.contact_email_enc, /contributor@example\.test/);
  assert.equal(row.guardian_consent_status, 'not_required');
  assert.equal(d1.sqlite.prepare('SELECT count(*) AS n FROM published_essays').get().n, 0);
  assert.equal(d1.sqlite.prepare('SELECT count(*) AS n FROM email_outbox').get().n, 1);

  const retry = await worker.fetch(formRequest('/api/submissions', submissionForm({ key })), env, { waitUntil() {} });
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), receipt);
  assert.equal(siteverifyCalls, 1, 'retry should not consume a second one-time Turnstile token');
  assert.equal(d1.sqlite.prepare('SELECT count(*) AS n FROM submissions').get().n, 1);
});

test('submission rejects a wrong origin and invalid Turnstile response', async () => {
  const wrongOrigin = new Request(`${ORIGIN}/api/submissions`, {
    method: 'POST', headers: { origin: 'https://attacker.test' }, body: submissionForm(),
  });
  const denied = await worker.fetch(wrongOrigin, env, { waitUntil() {} });
  assert.equal(denied.status, 403);

  globalThis.fetch = async url => {
    if (String(url).includes('/turnstile/v0/siteverify')) return Response.json({ success: true, hostname: 'evil.test', action: 'tes_contribute' });
    throw new Error(`Unexpected URL ${url}`);
  };
  const rejected = await worker.fetch(formRequest('/api/submissions', submissionForm({ key: 'tes-idempotency-key-0000000003' })), env, { waitUntil() {} });
  assert.equal(rejected.status, 403);
  assert.equal(d1.sqlite.prepare('SELECT count(*) AS n FROM submissions').get().n, 0);
});

test('Worker rejects whitespace title, oversized display name and emoji-only essay on the server', async () => {
  const blankTitle = submissionForm({ key: 'tes-idempotency-key-0000000007' });
  blankTitle.set('title', '   ');
  const blankTitleResponse = await worker.fetch(formRequest('/api/submissions', blankTitle), env, { waitUntil() {} });
  assert.equal(blankTitleResponse.status, 400);
  assert.match((await blankTitleResponse.json()).error, /Essay title/);

  const oversizedName = submissionForm({ key: 'tes-idempotency-key-0000000008' });
  oversizedName.set('attributionType', 'preferred_name');
  oversizedName.set('attributionName', 'A'.repeat(1000));
  const oversizedNameResponse = await worker.fetch(formRequest('/api/submissions', oversizedName), env, { waitUntil() {} });
  assert.equal(oversizedNameResponse.status, 400);
  assert.match((await oversizedNameResponse.json()).error, /Display name/);

  const emojiEssay = submissionForm({ key: 'tes-idempotency-key-0000000009' });
  emojiEssay.set('essayText', '🧡'.repeat(100));
  const emojiEssayResponse = await worker.fetch(formRequest('/api/submissions', emojiEssay), env, { waitUntil() {} });
  assert.equal(emojiEssayResponse.status, 400);
  assert.match((await emojiEssayResponse.json()).error, /meaningful letters or numbers/);

  assert.equal(d1.sqlite.prepare('SELECT count(*) AS n FROM submissions').get().n, 0);
  assert.equal(siteverifyCalls, 0);
});

test('Worker validates email format and rejects oversized request streams before parsing', async () => {
  const invalidEmail = submissionForm({ key: 'tes-idempotency-key-0000000010' });
  invalidEmail.set('contactEmail', 'writer@invalid');
  const invalidEmailResponse = await worker.fetch(formRequest('/api/submissions', invalidEmail), env, { waitUntil() {} });
  assert.equal(invalidEmailResponse.status, 400);
  assert.match((await invalidEmailResponse.json()).error, /valid email/);

  const oversized = new FormData();
  oversized.set('large', 'x'.repeat(180_000));
  const oversizedResponse = await worker.fetch(formRequest('/api/submissions', oversized), env, { waitUntil() {} });
  assert.equal(oversizedResponse.status, 413);
  assert.match((await oversizedResponse.json()).error, /too large/i);
});

test('original document upload is refused in the production submission endpoint', async () => {
  const form = submissionForm({ key: 'tes-idempotency-key-0000000004' });
  form.set('originalFile', new File(['%PDF-1.7'], 'essay.pdf', { type: 'application/pdf' }));
  const response = await worker.fetch(formRequest('/api/submissions', form), env, { waitUntil() {} });
  assert.equal(response.status, 415);
  assert.match((await response.json()).error, /temporarily unavailable/);
});

test('HEAD requests preserve GET status and return no body', async () => {
  const response = await fetchWorker('/essays', { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
});

test('all contributor email templates provide specific HTML and plain-text updates', () => {
  const payload = { title: '<An Essay>', reference: 'TES-ABCD', url: 'https://tes.test/essays/an-essay' };
  const cases = [
    ['submission_received', /not approved or published yet/i],
    ['more_information', /Please reply to this email/i],
    ['approved', /not public until an editor publishes it/i],
    ['declined', /not moving forward with publication/i],
    ['published', /https:\/\/tes\.test\/essays\/an-essay/],
  ];
  for (const [template, expectedText] of cases) {
    const message = emailMarkup(template, payload);
    assert.match(message.subject, /The Essay Shelf/);
    assert.match(message.text, expectedText, `${template} plain-text body`);
    assert.doesNotMatch(message.html, /<script>/i, `${template} HTML must escape contributor text`);
    assert.match(message.html, /&lt;An Essay&gt;/, `${template} should preserve title while escaping HTML`);
  }
});

test('outbox skips honestly without provider credentials and sends with idempotency when configured', async () => {
  const encryptedTo = await encryptPrivate('writer@example.test', env);
  const encryptedPayload = await encryptPrivate(JSON.stringify({ title: 'A story', reference: 'TES-ABCD' }), env);
  const now = new Date().toISOString();
  d1.sqlite.prepare(`INSERT INTO email_outbox (id,recipient_enc,template_key,payload_json,status,attempts,next_attempt_at,created_at,updated_at)
    VALUES ('mail-1',?,'submission_received',?,'queued',0,?,?,?)`).run(encryptedTo, encryptedPayload, now, now, now);
  const skipped = await drainOutbox({ ...env, RESEND_API_KEY: '' });
  assert.equal(skipped.skipped, true);
  assert.equal(d1.sqlite.prepare("SELECT status FROM email_outbox WHERE id='mail-1'").get().status, 'queued');

  let sentRequest;
  const sent = await drainOutbox({ ...env, RESEND_API_KEY: 're_test_key' }, { fetcher: async (url, init) => {
    sentRequest = { url, init };
    return Response.json({ id: 're_123' });
  } });
  assert.deepEqual(sent, { processed: 1, skipped: false });
  assert.equal(d1.sqlite.prepare("SELECT status FROM email_outbox WHERE id='mail-1'").get().status, 'sent');
  assert.equal(sentRequest.init.headers['idempotency-key'], 'tes-outbox-mail-1');
  assert.match(sentRequest.init.body, /writer@example\.test/);
});


let matchingFixtureNumber=0;
function insertMatchingEssay(db,{id=null,title='A story about curiosity',visibility='published',embeddingStatus='pending'}={}){
  const now=new Date().toISOString(); const essayId=id||`matching-${++matchingFixtureNumber}`; const submissionId=`submission-${essayId}`;
  db.sqlite.prepare(`INSERT INTO submissions
    (id,reference_code,title,category,essay_text,attribution_type,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,idempotency_key,created_at,updated_at)
    VALUES (?,?,?,'Personal statement','encrypted source','anonymous','encrypted','hash','v1','consent',?,?,?,?)`)
    .run(submissionId,`REF-${essayId}`,title,now,`key-${essayId}`,now,now);
  db.sqlite.prepare(`INSERT INTO published_essays
    (id,submission_id,slug,title,category,essay_text,attribution,visibility,theme_tags,background_category,intended_major,embedding_status,embedding_attempts,embedding_claim_token,embedding_claimed_until,published_at,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,'["intellectual_curiosity"]','not_stated',NULL,?,0,NULL,NULL,?,?,?)`)
    .run(essayId,submissionId,essayId,title,'Personal statement',
      'I learned to explore difficult questions with patience, curiosity and care. '.repeat(12),
      'Anonymous',visibility,embeddingStatus,now,now,now);
  return essayId;
}

test('embedding queue backfills legacy NULL and pending public essays, excluding unpublished essays',async()=>{
  const legacy=insertMatchingEssay(d1,{id:'legacy-public',embeddingStatus:null});
  const pending=insertMatchingEssay(d1,{id:'pending-public',embeddingStatus:'pending'});
  insertMatchingEssay(d1,{id:'hidden-public',visibility:'unpublished',embeddingStatus:'pending'});
  const vectors=new Map(); let inferenceCalls=0;
  const matchingEnv=makeEnv(d1,{
    AI:{run:async(_model,input)=>{inferenceCalls+=1;assert.ok(Array.isArray(input.text) && input.text[0].length<=1400);return{data:[Array(768).fill(0.125)]};}},
    ESSAY_VECTORS:{
      upsert:async(items)=>{items.forEach((item)=>vectors.set(item.id,item.values));return{};},
      deleteByIds:async(ids)=>{ids.forEach((id)=>vectors.delete(id));return{};},
      query:async()=>({matches:[]}),
    },
  });
  const result=await processEmbeddingQueue(matchingEnv,{limit:2});
  assert.deepEqual(result,{processed:2,failed:0,claimed:2,skipped:false});
  assert.equal(inferenceCalls,2);
  assert.deepEqual([...vectors.keys()].sort(),[legacy,pending].sort());
  assert.equal(d1.sqlite.prepare('SELECT embedding_status FROM published_essays WHERE id=?').get(legacy).embedding_status,'embedded');
});

test('embedding claim prevents overlapping scheduled runs from processing one essay twice',async()=>{
  insertMatchingEssay(d1,{id:'claim-once'});
  let inferenceCalls=0;
  const matchingEnv=makeEnv(d1,{
    AI:{run:async()=>{inferenceCalls+=1;return{data:[Array(768).fill(0.2)]};}},
    ESSAY_VECTORS:{upsert:async()=>({}),deleteByIds:async()=>({}),query:async()=>({matches:[]})},
  });
  await Promise.all([processEmbeddingQueue(matchingEnv),processEmbeddingQueue(matchingEnv)]);
  assert.equal(inferenceCalls,1);
  assert.equal(d1.sqlite.prepare('SELECT embedding_status FROM published_essays WHERE id=?').get('claim-once').embedding_status,'embedded');
});

test('embedding queue retries failures three times and marks an exhausted essay failed',async()=>{
  const id=insertMatchingEssay(d1,{id:'will-fail'});
  const failedEnv=makeEnv(d1,{
    AI:{run:async()=>{throw new Error('temporary inference failure');}},
    ESSAY_VECTORS:{upsert:async()=>({}),deleteByIds:async()=>({}),query:async()=>({matches:[]})},
  });
  await processEmbeddingQueue(failedEnv); await processEmbeddingQueue(failedEnv); await processEmbeddingQueue(failedEnv);
  const row=d1.sqlite.prepare('SELECT embedding_status,embedding_attempts,embedding_claim_token FROM published_essays WHERE id=?').get(id);
  assert.deepEqual(Object.values(row),['failed',3,null]);
  const last=await processEmbeddingQueue(failedEnv);
  assert.equal(last.processed,0); assert.equal(last.failed,0);
});

test('public write schemas reject unknown and repeated fields before persistence', async () => {
  const unknownContact = new FormData();
  unknownContact.set('email', 'reader@example.test');
  unknownContact.set('message', 'A question about the project.');
  unknownContact.set('administrator', 'true');
  const unknownResponse = await worker.fetch(formRequest('/api/contact', unknownContact), env, { waitUntil() {} });
  assert.equal(unknownResponse.status, 400);
  assert.equal(d1.sqlite.prepare('SELECT COUNT(*) AS count FROM contact_messages').get().count, 0);

  const repeatedContact = new FormData();
  repeatedContact.set('email', 'reader@example.test');
  repeatedContact.set('message', 'A question about the project.');
  repeatedContact.append('email', 'second@example.test');
  const repeatedResponse = await worker.fetch(formRequest('/api/contact', repeatedContact), env, { waitUntil() {} });
  assert.equal(repeatedResponse.status, 400);
  assert.equal(d1.sqlite.prepare('SELECT COUNT(*) AS count FROM contact_messages').get().count, 0);

  const unknownSubmission = submissionForm({ key: 'tes-idempotency-key-schema-extra-0001' });
  unknownSubmission.set('staffRole', 'administrator');
  const submissionResponse = await worker.fetch(formRequest('/api/submissions', unknownSubmission), env, { waitUntil() {} });
  assert.equal(submissionResponse.status, 400);
  assert.equal(d1.sqlite.prepare('SELECT COUNT(*) AS count FROM submissions').get().count, 0);
});

test('contact and removal public writes require action-specific Turnstile verification',async()=>{
  const contact=new FormData();
  contact.set('email','reader@example.test');
  contact.set('message','A question about how this collection works.');
  let missing=await worker.fetch(formRequest('/api/contact',contact),env,{waitUntil(){}});
  assert.equal(missing.status,403);

  const contactVerified=new FormData();
  for (const [key,value] of contact.entries()) contactVerified.set(key,value);
  contactVerified.set('cf-turnstile-response','test-turnstile-contact-token');
  const contactResponse=await worker.fetch(formRequest('/api/contact',contactVerified),env,{waitUntil(){}});
  assert.equal(contactResponse.status,201);

  const removal=new FormData();
  removal.set('email','reader@example.test');
  removal.set('message','Please review a concern about this published essay.');
  let removalMissing=await worker.fetch(formRequest('/api/removal-requests',removal),env,{waitUntil(){}});
  assert.equal(removalMissing.status,403);

  const removalVerified=new FormData();
  for (const [key,value] of removal.entries()) removalVerified.set(key,value);
  removalVerified.set('cf-turnstile-response','test-turnstile-removal-token');
  const removalResponse=await worker.fetch(formRequest('/api/removal-requests',removalVerified),env,{waitUntil(){}});
  assert.equal(removalResponse.status,201);
});

test('anonymous matching requires forty published essays before making an AI call',async()=>{
  const form=new FormData(); form.set('description','I enjoy mathematics, building things and learning from unusual perspectives.');
  const disabled=await worker.fetch(formRequest('/api/match',form),makeEnv(d1),{waitUntil(){}});
  assert.equal(disabled.status,503);
  let modelCalls=0, vectorQueries=0;
  const matchingEnv=makeEnv(d1,{
    ESSAY_MATCHING_ENABLED:'true',
    AI:{run:async()=>{modelCalls+=1;return{data:[Array(768).fill(0.2)]};}},
    ESSAY_VECTORS:{
      upsert:async()=>({}),deleteByIds:async()=>({}),
      query:async()=>{vectorQueries+=1;return{matches:[]};},
    },
  });
  const belowThreshold=await worker.fetch(formRequest('/api/match',form),matchingEnv,{waitUntil(){}});
  assert.equal(belowThreshold.status,503);
  assert.equal(modelCalls,0);
  assert.equal(vectorQueries,0);
});

test('anonymous matching returns only published embedded essays and never persists reader text',async()=>{
  const ids=[]; for(let i=0;i<40;i+=1)ids.push(insertMatchingEssay(d1,{id:`visible-${i}`,title:`Published essay ${i}`,embeddingStatus:'embedded'}));
  const hidden=insertMatchingEssay(d1,{id:'unpublished-vector',visibility:'unpublished',embeddingStatus:'embedded'});
  const pending=insertMatchingEssay(d1,{id:'pending-vector',embeddingStatus:'pending'});
  const readerText='I am interested in science, community work, independent projects and learning through difficult questions.';
  let modelInput=[];
  const matchingEnv=makeEnv(d1,{
    ESSAY_MATCHING_ENABLED:'true',
    AI:{run:async(_model,input)=>{modelInput=input.text;return{data:[Array(768).fill(0.3)]};}},
    ESSAY_VECTORS:{
      query:async()=>({matches:[{id:ids[3],score:0.82},{id:hidden,score:0.91},{id:pending,score:0.88},{id:ids[1],score:0.74},{id:'not-in-d1',score:0.7}]}),
      upsert:async()=>({}),deleteByIds:async()=>({}),
    },
  });
  const form=new FormData();
  form.set('description',readerText);
  form.set('cf-turnstile-response','test-turnstile-match-token');
  const response=await worker.fetch(formRequest('/api/match',form),matchingEnv,{waitUntil(){}});
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.deepEqual(payload.matches.map((essay)=>essay.id),[ids[3],ids[1]]);
  assert.ok(modelInput.join(' ').includes(readerText));
  assert.equal(JSON.stringify(d1.sqlite.prepare('SELECT * FROM rate_limit_events').all()).includes(readerText),false);
  assert.equal(JSON.stringify(d1.sqlite.prepare('SELECT * FROM audit_events').all()).includes(readerText),false);
  assert.equal(JSON.stringify(d1.sqlite.prepare('SELECT * FROM submissions').all()).includes(readerText),false);
  assert.equal(JSON.stringify(payload).includes('score'),false);
});

test('matching rejects missing or invalid Turnstile tokens before making an AI call',async()=>{
  for(let i=0;i<40;i+=1)insertMatchingEssay(d1,{id:`turnstile-ready-${i}`,embeddingStatus:'embedded'});
  let modelCalls=0;
  const matchingEnv=makeEnv(d1,{
    ESSAY_MATCHING_ENABLED:'true',
    AI:{run:async()=>{modelCalls+=1;return{data:[Array(768).fill(0.1)]};}},
    ESSAY_VECTORS:{query:async()=>({matches:[]}),upsert:async()=>({}),deleteByIds:async()=>({})},
  });
  const form=new FormData();
  form.set('description','I enjoy mathematics, building things and learning from unusual perspectives.');
  form.set('cf-turnstile-response','bad-turnstile-token');
  const response=await worker.fetch(formRequest('/api/match',form),matchingEnv,{waitUntil(){}});
  assert.equal(response.status,403);
  assert.equal(modelCalls,0);
});

test('native Workers rate limiting blocks matching requests before reaching the embedding model',async()=>{
  for(let i=0;i<40;i+=1)insertMatchingEssay(d1,{id:`native-limit-${i}`,embeddingStatus:'embedded'});
  let modelCalls=0;
  let limiterCalls=0;
  const matchingEnv=makeEnv(d1,{
    ESSAY_MATCHING_ENABLED:'true',
    MATCHING_RATE_LIMITER:{limit:async({key})=>{
      limiterCalls+=1;
      assert.equal(key,'tes.test:essay_match:203.0.113.18');
      return{success:false};
    }},
    AI:{run:async()=>{modelCalls+=1;return{data:[Array(768).fill(0.1)]};}},
    ESSAY_VECTORS:{query:async()=>({matches:[]}),upsert:async()=>({}),deleteByIds:async()=>({})},
  });
  const form=new FormData();
  form.set('description','I enjoy mathematics, building things and learning from unusual perspectives.');
  form.set('cf-turnstile-response','test-turnstile-token');
  const response=await worker.fetch(formRequest('/api/match',form,{headers:{'cf-connecting-ip':'203.0.113.18'}}),matchingEnv,{waitUntil(){}});
  assert.equal(response.status,429);
  assert.equal(limiterCalls,1);
  assert.equal(modelCalls,0);
});

test('Worker copyright fallback includes an action-bound removal form',async()=>{
  const response=await worker.fetch(new Request(`${ORIGIN}/copyright`),env,{waitUntil(){}});
  const html=await response.text();
  assert.equal(response.status,200);
  assert.match(html,/id="removal-form"/);
  assert.match(html,/data-action="tes_removal"/);
  assert.match(html,/challenges.cloudflare.com\/turnstile\/v0\/api.js/);
});

test('matching page stays unavailable until matching is explicitly enabled and the collection is large enough',async()=>{
  const unavailable=await worker.fetch(new Request(`${ORIGIN}/match`),makeEnv(d1),{waitUntil(){}});
  const html=await unavailable.text();
  assert.equal(unavailable.status,200);
  assert.match(html,/Personalized matching is not open yet/);
  assert.doesNotMatch(html,/id="matching-form"/);
  for(let i=0;i<40;i+=1)insertMatchingEssay(d1,{id:`page-ready-${i}`,embeddingStatus:'embedded'});
  const readyEnv=makeEnv(d1,{
    ESSAY_MATCHING_ENABLED:'true',
    AI:{run:async()=>({data:[Array(768).fill(0.1)]})},
    ESSAY_VECTORS:{query:async()=>({matches:[]}),upsert:async()=>({}),deleteByIds:async()=>({})},
  });
  const ready=await worker.fetch(new Request(`${ORIGIN}/match`),readyEnv,{waitUntil(){}});
  const readyHtml=await ready.text();
  assert.match(readyHtml,/id="matching-form"/);
  assert.match(readyHtml,/data-action="tes_match"/);
  assert.match(readyHtml,/challenges.cloudflare.com\/turnstile\/v0\/api.js/);
});

let accessSigningPair;
let accessJwk;
async function accessToken(email, sub) {
  if (!accessSigningPair) {
    accessSigningPair = await crypto.subtle.generateKey({
      name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
    }, true, ['sign', 'verify']);
    accessJwk = await crypto.subtle.exportKey('jwk', accessSigningPair.publicKey);
    Object.assign(accessJwk, { kid: 'tes-access-test-key', use: 'sig', alg: 'RS256' });
  }
  const b64url = value => Buffer.from(value).toString('base64url');
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'tes-access-test-key' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(JSON.stringify({
    iss: env.ACCESS_TEAM_DOMAIN,
    aud: [env.ACCESS_AUD],
    exp: now + 300,
    iat: now,
    email,
    sub,
  }));
  const content = `${header}.${payload}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', accessSigningPair.privateKey, new TextEncoder().encode(content));
  return `${content}.${b64url(new Uint8Array(signature))}`;
}

async function installAccessJwks() {
  if (!accessJwk) await accessToken('jwks-fixture@tes.test', 'access-sub-jwks-fixture');
  const fallbackFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('/cdn-cgi/access/certs')) return Response.json({ keys: [accessJwk] });
    return fallbackFetch(url, init);
  };
}

function staff(id, email, role, name) {
  const now = new Date().toISOString();
  d1.sqlite.prepare(`INSERT INTO staff_users (id,email,display_name,role,is_active,created_at,updated_at)
    VALUES (?,?,?,?,1,?,?)`).run(id, email, name, role, now, now);
}

function authenticatedRequest(path, token, { method = 'GET', body, headers = {} } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers: { 'cf-access-jwt-assertion': token, ...(method !== 'GET' ? { origin: ORIGIN } : {}), ...headers },
    ...(body !== undefined ? { body } : {}),
  });
}

test('contribution honeypot discards bot submissions before Turnstile or database work', async () => {
  const form = submissionForm({ key: 'tes-idempotency-key-honeypot-0001' });
  form.set('website', 'automated-spam');
  const response = await worker.fetch(formRequest('/api/submissions', form), env, { waitUntil() {} });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { ok: true, reference: 'TES-RECEIVED' });
  assert.equal(siteverifyCalls, 0, 'honeypot requests must not consume a single-use Turnstile token');
  assert.equal(d1.sqlite.prepare('SELECT COUNT(*) AS count FROM submissions').get().count, 0);
  assert.equal(d1.sqlite.prepare('SELECT COUNT(*) AS count FROM idempotency_records').get().count, 0);
});

test('contact and removal honeypots discard bot submissions without storing records', async () => {
  const contact = new FormData();
  contact.set('website', 'automated-spam');
  const contactResponse = await worker.fetch(formRequest('/api/contact', contact), env, { waitUntil() {} });
  assert.equal(contactResponse.status, 202);
  assert.equal(d1.sqlite.prepare('SELECT COUNT(*) AS count FROM contact_messages').get().count, 0);

  const removal = new FormData();
  removal.set('website', 'automated-spam');
  const removalResponse = await worker.fetch(formRequest('/api/removal-requests', removal), env, { waitUntil() {} });
  assert.equal(removalResponse.status, 202);
  assert.equal(d1.sqlite.prepare('SELECT COUNT(*) AS count FROM removal_requests').get().count, 0);
});

test('Cloudflare Access JWT gates admin routes and reviewer access is assignment-scoped', async () => {
  staff('reviewer-1', 'reviewer@tes.test', 'reviewer', 'Review Person');
  staff('editor-1', 'editor@tes.test', 'editor', 'Edit Person');
  staff('admin-1', 'admin@tes.test', 'administrator', 'Admin Person');

  const keyAssigned = 'tes-idempotency-key-reviewer-0001';
  const assignedResponse = await worker.fetch(formRequest('/api/submissions', submissionForm({ key: keyAssigned })), env, { waitUntil() {} });
  assert.equal(assignedResponse.status, 201);
  const assignedReceipt = await assignedResponse.json();
  const assigned = d1.sqlite.prepare('SELECT id FROM submissions WHERE reference_code=?').get(assignedReceipt.reference);
  const now = new Date().toISOString();
  d1.sqlite.prepare('UPDATE submissions SET assigned_to=?,assigned_at=? WHERE id=?').run('reviewer-1', now, assigned.id);

  const unassignedResponse = await worker.fetch(formRequest('/api/submissions', submissionForm({ key: 'tes-idempotency-key-unassigned-0001' })), env, { waitUntil() {} });
  assert.equal(unassignedResponse.status, 201);
  const unassignedReceipt = await unassignedResponse.json();

  await installAccessJwks();

  const reviewerJwt = await accessToken('reviewer@tes.test', 'access-sub-reviewer');
  const dashboard = await worker.fetch(authenticatedRequest('/admin', reviewerJwt), env, { waitUntil() {} });
  assert.equal(dashboard.status, 200);
  const dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, new RegExp(assignedReceipt.reference));
  assert.doesNotMatch(dashboardHtml, new RegExp(unassignedReceipt.reference));
  assert.doesNotMatch(dashboardHtml, /contributor@example\.test/);

  const detail = await worker.fetch(authenticatedRequest(`/admin/submissions/${assignedReceipt.reference}`, reviewerJwt), env, { waitUntil() {} });
  assert.equal(detail.status, 200);
  const detailHtml = await detail.text();
  assert.match(detailHtml, /Hidden for reviewer role/);
  assert.doesNotMatch(detailHtml, /Essay matching metadata/);
  assert.doesNotMatch(detailHtml, /contributor@example\.test/);
  const deniedUnassigned = await worker.fetch(authenticatedRequest(`/admin/submissions/${unassignedReceipt.reference}`, reviewerJwt), env, { waitUntil() {} });
  assert.equal(deniedUnassigned.status, 404);

  const forbiddenForm = new FormData(); forbiddenForm.set('status', 'under_review');
  const forbidden = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${assignedReceipt.reference}/status`, reviewerJwt, {
    method: 'POST', body: forbiddenForm,
  }), env, { waitUntil() {} });
  assert.equal(forbidden.status, 403);

  const forbiddenTagsForm = new FormData();
  forbiddenTagsForm.append('themeTags', 'intellectual_curiosity');
  forbiddenTagsForm.set('backgroundCategory', 'not_stated');
  const forbiddenTags = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${assignedReceipt.reference}/matching-tags`, reviewerJwt, {
    method: 'POST', body: forbiddenTagsForm,
  }), env, { waitUntil() {} });
  assert.equal(forbiddenTags.status, 403, 'reviewers cannot assign matching metadata');

  const noteForm = new FormData(); noteForm.set('note', 'This is an editorial note for the assigned essay.');
  const cookieToken = detail.headers.get('set-cookie').split(';')[0].split('=').slice(1).join('=');
  const note = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${assignedReceipt.reference}/note`, reviewerJwt, {
    method: 'POST', body: noteForm,
    headers: { cookie: `__Host-tes_admin_csrf=${cookieToken}`, 'x-csrf-token': cookieToken },
  }), env, { waitUntil() {} });
  assert.equal(note.status, 200);
  const storedNote = d1.sqlite.prepare('SELECT note FROM review_notes WHERE submission_id=?').get(assigned.id);
  assert.notEqual(storedNote.note, 'This is an editorial note for the assigned essay.');

  const noToken = await worker.fetch(new Request(`${ORIGIN}/admin`), env, { waitUntil() {} });
  assert.equal(noToken.status, 401);
});

test('a single configured Access identity can bootstrap the first administrator exactly once', async () => {
  env.BOOTSTRAP_ADMIN_EMAIL = 'founder@tes.test';
  await installAccessJwks();
  const otherJwt = await accessToken('visitor@tes.test', 'access-sub-visitor');
  const other = await worker.fetch(authenticatedRequest('/admin', otherJwt), env, { waitUntil() {} });
  assert.equal(other.status, 403);
  assert.equal(d1.sqlite.prepare('SELECT count(*) AS n FROM staff_users').get().n, 0);

  const founderJwt = await accessToken('founder@tes.test', 'access-sub-founder');
  const founder = await worker.fetch(authenticatedRequest('/admin', founderJwt), env, { waitUntil() {} });
  assert.equal(founder.status, 200);
  const admin = d1.sqlite.prepare('SELECT * FROM staff_users WHERE email=?').get('founder@tes.test');
  assert.equal(admin.role, 'administrator');
  assert.equal(admin.access_subject, 'access-sub-founder');

  const attemptedSecond = await worker.fetch(authenticatedRequest('/admin', otherJwt), env, { waitUntil() {} });
  assert.equal(attemptedSecond.status, 403);
  assert.equal(d1.sqlite.prepare("SELECT count(*) AS n FROM staff_users WHERE role='administrator' AND is_active=1").get().n, 1);
});

test('editorial approval and publication are separate; publication creates a public essay and audit trail', async () => {
  staff('admin-2', 'publisher@tes.test', 'administrator', 'Publisher');
  await installAccessJwks();
  const receiptResponse = await worker.fetch(formRequest('/api/submissions', submissionForm({ key: 'tes-idempotency-key-publication-0001' })), env, { waitUntil() {} });
  assert.equal(receiptResponse.status, 201);
  const receipt = await receiptResponse.json();
  const jwt = await accessToken('publisher@tes.test', 'access-sub-publisher');

  const detailResponse = await worker.fetch(authenticatedRequest(`/admin/submissions/${receipt.reference}`, jwt), env, { waitUntil() {} });
  assert.equal(detailResponse.status, 200);
  const cookieToken = detailResponse.headers.get('set-cookie').split(';')[0].split('=').slice(1).join('=');
  const cookieHeaders = { cookie: `__Host-tes_admin_csrf=${cookieToken}`, 'x-csrf-token': cookieToken };

  async function statusChange(next) {
    const form = new FormData(); form.set('status', next); form.set('reason', `Editorial review moved to ${next}.`);
    return worker.fetch(authenticatedRequest(`/api/admin/submissions/${receipt.reference}/status`, jwt, {
      method: 'POST', body: form, headers: cookieHeaders,
    }), env, { waitUntil() {} });
  }
  assert.equal((await statusChange('under_review')).status, 200);
  assert.equal((await statusChange('approved')).status, 200);
  const approvedDetail = await worker.fetch(authenticatedRequest(`/admin/submissions/${receipt.reference}`, jwt), env, { waitUntil() {} });
  const approvedDetailHtml = await approvedDetail.text();
  assert.match(approvedDetailHtml, /Editorial review moved to approved\./, 'encrypted review reason is decrypted for authorized staff');
  assert.match(approvedDetailHtml, /Essay matching metadata/, 'editors can assign tags in the protected submission detail screen');
  assert.match(approvedDetailHtml, /name="themeTags"/);
  assert.match(approvedDetailHtml, /name="backgroundCategory"/);
  assert.match(approvedDetailHtml, /name="intendedMajor"/);
  const beforePublish = await fetchWorker('/essays/learning-to-speak-up');
  assert.equal(beforePublish.status, 404, 'approval alone must not create a public URL');

  const publishWithoutTags = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${receipt.reference}/publish`, jwt, {
    method: 'POST', headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(publishWithoutTags.status, 409, 'an essay cannot be published before editorial matching tags are assigned');

  const invalidTagsForm = new FormData();
  invalidTagsForm.append('themeTags', 'reader_supplied_value');
  invalidTagsForm.set('backgroundCategory', 'not_stated');
  const invalidTags = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${receipt.reference}/matching-tags`, jwt, {
    method: 'POST', body: invalidTagsForm, headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(invalidTags.status, 400, 'only values from the controlled taxonomy are accepted');

  const tagsForm = new FormData();
  tagsForm.append('themeTags', 'challenge_resilience');
  tagsForm.append('themeTags', 'intellectual_curiosity');
  tagsForm.set('backgroundCategory', 'international_education');
  tagsForm.set('intendedMajor', 'mathematics');
  const saveTags = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${receipt.reference}/matching-tags`, jwt, {
    method: 'POST', body: tagsForm, headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(saveTags.status, 200);
  assert.equal((await saveTags.json()).ok, true);
  const privateTags = d1.sqlite.prepare('SELECT theme_tags,background_category,intended_major FROM submissions WHERE reference_code=?').get(receipt.reference);
  assert.deepEqual(JSON.parse(privateTags.theme_tags), ['intellectual_curiosity','challenge_resilience'], 'themes are stored in stable taxonomy order');
  assert.equal(privateTags.background_category, 'international_education');
  assert.equal(privateTags.intended_major, 'mathematics');

  const publish = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${receipt.reference}/publish`, jwt, {
    method: 'POST', headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(publish.status, 200);
  const publishBody = await publish.json();
  assert.match(publishBody.url, /^\/essays\/learning-to-speak-up-/);
  const publicResponse = await fetchWorker(publishBody.url);
  assert.equal(publicResponse.status, 200);
  const publicHtml = await publicResponse.text();
  assert.match(publicHtml, /Learning to speak up/);
  assert.match(publicHtml, /A careful essay about finding a voice/);
  assert.match(publicHtml, /Anonymous/);
  assert.doesNotMatch(publicHtml, /contributor@example\.test/);
  assert.doesNotMatch(publicHtml, /intellectual_curiosity|challenge_resilience/, 'internal tag keys are not rendered on the public essay page');
  assert.equal(d1.sqlite.prepare("SELECT status FROM submissions WHERE reference_code=?").get(receipt.reference).status, 'published');
  const publishedTags = d1.sqlite.prepare('SELECT theme_tags,background_category,intended_major,embedding_status,embedded_at FROM published_essays WHERE submission_id=(SELECT id FROM submissions WHERE reference_code=?)').get(receipt.reference);
  assert.deepEqual(JSON.parse(publishedTags.theme_tags), ['intellectual_curiosity','challenge_resilience']);
  assert.equal(publishedTags.background_category, 'international_education');
  assert.equal(publishedTags.intended_major, 'mathematics');
  assert.equal(publishedTags.embedding_status, 'pending');
  assert.equal(publishedTags.embedded_at, null);
  assert.equal(d1.sqlite.prepare("SELECT count(*) AS n FROM audit_events WHERE action='essay.published'").get().n, 1);

  // Changing editorial tags on an already-published essay updates its public projection
  // and resets its future embedding state so the vector index can be refreshed.
  const submissionId = d1.sqlite.prepare('SELECT id FROM submissions WHERE reference_code=?').get(receipt.reference).id;
  const simulatedEmbeddedAt = new Date().toISOString();
  d1.sqlite.prepare("UPDATE published_essays SET embedding_status='embedded',embedded_at=? WHERE submission_id=?").run(simulatedEmbeddedAt, submissionId);
  const unchangedTagsForm = new FormData();
  unchangedTagsForm.append('themeTags', 'intellectual_curiosity');
  unchangedTagsForm.append('themeTags', 'challenge_resilience');
  unchangedTagsForm.set('backgroundCategory', 'international_education');
  unchangedTagsForm.set('intendedMajor', 'mathematics');
  const unchangedTags = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${receipt.reference}/matching-tags`, jwt, {
    method: 'POST', body: unchangedTagsForm, headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(unchangedTags.status, 200);
  const stillEmbedded = d1.sqlite.prepare('SELECT embedding_status,embedded_at FROM published_essays WHERE submission_id=?').get(submissionId);
  assert.equal(stillEmbedded.embedding_status, 'embedded', 'saving unchanged tags must not schedule unnecessary re-embedding');
  assert.equal(stillEmbedded.embedded_at, simulatedEmbeddedAt);

  const retagForm = new FormData();
  retagForm.append('themeTags', 'community_service');
  retagForm.append('themeTags', 'identity_belonging');
  retagForm.set('backgroundCategory', 'first_generation');
  retagForm.set('intendedMajor', 'computer_science');
  const retag = await worker.fetch(authenticatedRequest(`/api/admin/submissions/${receipt.reference}/matching-tags`, jwt, {
    method: 'POST', body: retagForm, headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(retag.status, 200);
  const retagged = d1.sqlite.prepare('SELECT theme_tags,background_category,intended_major,embedding_status,embedded_at FROM published_essays WHERE submission_id=?').get(submissionId);
  assert.deepEqual(JSON.parse(retagged.theme_tags), ['identity_belonging','community_service']);
  assert.equal(retagged.background_category, 'first_generation');
  assert.equal(retagged.intended_major, 'computer_science');
  assert.equal(retagged.embedding_status, 'pending');
  assert.equal(retagged.embedded_at, null);
  assert.equal(d1.sqlite.prepare("SELECT count(*) AS n FROM audit_events WHERE action='submission.matching_tags_updated'").get().n, 2);

  // A rights/removal request enters the editorial state machine; declining it
  // restores the published state, while completing a later request unpublishes.
  const slug = publishBody.url.split('/').at(-1);
  async function requestRemoval(message) {
    const form = new FormData();
    form.set('slug', slug);
    form.set('email', 'reader@example.test');
    form.set('message', message);
    form.set('cf-turnstile-response', 'test-turnstile-removal-token');
    const response = await worker.fetch(formRequest('/api/removal-requests', form), env, { waitUntil() {} });
    assert.equal(response.status, 201);
    return d1.sqlite.prepare('SELECT id FROM removal_requests ORDER BY created_at DESC LIMIT 1').get().id;
  }
  const firstRemoval = await requestRemoval('Please review this essay for a privacy concern.');
  assert.equal(d1.sqlite.prepare('SELECT status FROM submissions WHERE reference_code=?').get(receipt.reference).status, 'removal_requested');
  const declineForm = new FormData(); declineForm.set('status', 'declined');
  const declined = await worker.fetch(authenticatedRequest(`/api/admin/removals/${firstRemoval}`, jwt, {
    method: 'POST', body: declineForm, headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(declined.status, 200);
  assert.equal(d1.sqlite.prepare('SELECT status FROM submissions WHERE reference_code=?').get(receipt.reference).status, 'published');
  assert.equal((await fetchWorker(publishBody.url)).status, 200);

  const secondRemoval = await requestRemoval('Please remove this essay from the public collection.');
  const completeForm = new FormData(); completeForm.set('status', 'completed');
  const completed = await worker.fetch(authenticatedRequest(`/api/admin/removals/${secondRemoval}`, jwt, {
    method: 'POST', body: completeForm, headers: cookieHeaders,
  }), env, { waitUntil() {} });
  assert.equal(completed.status, 200);
  assert.equal(d1.sqlite.prepare('SELECT status FROM submissions WHERE reference_code=?').get(receipt.reference).status, 'withdrawn');
  assert.equal((await fetchWorker(publishBody.url)).status, 404);
});

test('data-encryption key rotation keeps old submissions decryptable with a previous-key ring', async () => {
  const oldEnv = { ...env, DATA_ENCRYPTION_KEY: Buffer.alloc(32, 11).toString('base64') };
  const plaintext = 'An essay already stored before key rotation.';
  const oldCiphertext = await encryptPrivate(plaintext, oldEnv);
  const rotatedEnv = {
    ...env,
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 22).toString('base64'),
    DATA_ENCRYPTION_KEY_PREVIOUS: oldEnv.DATA_ENCRYPTION_KEY,
  };
  const newCiphertext = await encryptPrivate('Newly encrypted content.', rotatedEnv);
  assert.equal(await decryptPrivate(oldCiphertext, rotatedEnv), plaintext);
  assert.equal(await decryptPrivate(newCiphertext, rotatedEnv), 'Newly encrypted content.');
  await assert.rejects(decryptPrivate(oldCiphertext, env), /key required to decrypt/);
});

test('private encryption round-trips and does not store plaintext', async () => {
  const secret = 'A private contributor paragraph.';
  const encrypted = await encryptPrivate(secret, env);
  assert.notEqual(encrypted, secret);
  assert.equal(await decryptPrivate(encrypted, env), secret);
});

test('static prerendered pages have a strict Cloudflare _headers policy', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const csp = headers.match(/Content-Security-Policy:\s*([^\n]+)/i)?.[1] || '';
  assert.ok(csp.includes("default-src 'none'"));
  assert.ok(csp.includes("script-src 'self'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("form-action 'self'"));
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*|data:/);
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/i);
  assert.match(headers, /Referrer-Policy:\s*strict-origin-when-cross-origin/i);
  assert.match(headers, /X-Frame-Options:\s*DENY/i);
  assert.match(headers, /Strict-Transport-Security:\s*max-age=31536000; includeSubDomains/i);
});


test('Access public signing keys use Cloudflare edge caching, not mutable per-isolate request state', async () => {
  const token = await accessToken('staff@tes.test', 'access-sub-cache-test');
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), cf: init.cf });
    return Response.json({ keys: [accessJwk] });
  };
  const first = await verifyAccessJwt(token, env);
  const second = await verifyAccessJwt(token, env);
  assert.equal(first.email, 'staff@tes.test');
  assert.equal(second.sub, 'access-sub-cache-test');
  assert.equal(calls.length, 2, 'Each request asks the platform edge cache; there is no module-level mutable JWKS cache.');
  assert.deepEqual(calls.map(call => call.cf), [
    { cacheTtl: 1800, cacheEverything: true },
    { cacheTtl: 1800, cacheEverything: true },
  ]);
});

test('Access unknown signing key triggers one edge-cache-bypassing JWKS refresh', async () => {
  const original = await accessToken('staff@tes.test', 'access-sub-rotation');
  const [encodedHeader, encodedPayload] = original.split('.');
  const b64url = value => Buffer.from(value).toString('base64url');
  const rotatedHeader = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'tes-rotated-key' }));
  const signingInput = `${rotatedHeader}.${encodedPayload}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', accessSigningPair.privateKey, new TextEncoder().encode(signingInput));
  const rotatedToken = `${signingInput}.${b64url(new Uint8Array(signature))}`;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push(init.cf);
    const key = calls.length === 1 ? { ...accessJwk, kid: 'tes-old-key' } : { ...accessJwk, kid: 'tes-rotated-key' };
    return Response.json({ keys: [key] });
  };
  const claims = await verifyAccessJwt(rotatedToken, env);
  assert.equal(claims.sub, 'access-sub-rotation');
  assert.deepEqual(calls, [
    { cacheTtl: 1800, cacheEverything: true },
    { cacheTtl: 0, cacheEverything: false },
  ]);
});
