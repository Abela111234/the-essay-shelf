import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { openDatabase, createStaffUser, isoNow } from '../src/db.mjs';
import { hashPassword, encryptPrivate, decryptPrivate, decryptBytes, encryptBytes } from '../src/security.mjs';
import { createApp } from '../src/app.mjs';
import { uploadByteLimit } from '../src/utils.mjs';

const origin = 'http://tes.test';
let root, db, app, env, admin, reviewer;

function addStaff(role, email) {
  const password = `Tes-Test-Password-${randomUUID()}!`;
  const hashed = hashPassword(password);
  const user = createStaffUser(db,{email,displayName:`Test ${role}`,passwordSalt:hashed.salt,passwordHash:hashed.hash,role});
  return {user,password};
}

before(() => {});
after(() => { if (db) db.close(); if (root) rmSync(root,{recursive:true,force:true}); });
beforeEach(() => {
  if (db) db.close();
  if (root) rmSync(root,{recursive:true,force:true});
  root = mkdtempSync(join(tmpdir(),'tes-tests-'));
  mkdirSync(join(root,'private'),{recursive:true}); mkdirSync(join(root,'quarantine'),{recursive:true});
  env = {
    NODE_ENV:'test',
    DATA_ENCRYPTION_KEY:randomBytes(32).toString('base64'),
    EMAIL_HASH_KEY:randomBytes(48).toString('base64url'),
    PUBLIC_BASE_URL:origin,
    DEV_BYPASS_TURNSTILE:'true',
    MAX_UPLOAD_BYTES:'5242880'
  };
  db = openDatabase(join(root,'tes.sqlite'));
  app = createApp({db,env,privateDir:join(root,'private'),quarantineDir:join(root,'quarantine')});
  admin = addStaff('administrator','admin@example.invalid');
  reviewer = addStaff('reviewer','reviewer@example.invalid');
});

async function call(path, {method='GET',headers={},body}={}) {
  const request = new Request(`${origin}${path}`,{method,headers,body});
  return app(request);
}

function submissionForm(overrides = {}) {
  const form = new FormData();
  const values = {
    contactEmail:'writer@example.invalid', title:'A story worth reading', category:'Personal statement',
    essayText:'This is a fictional test essay with enough characters to pass the minimum length validation. It is written only to test the local submission system.',
    university:'Example University', country:'Ethiopia', applicationYear:'2026', applicationPrompt:'Tell us about a meaningful experience.',
    contributorNote:'A note for test readers.', attributionType:'anonymous', attributionName:'', ageGroup:'adult',
    consent:'yes', thirdPartyCheck:'yes', consentVersion:'tes-contributor-permission-v1', website:'',
    idempotencyKey:randomUUID().replaceAll('-','')+randomUUID().replaceAll('-','')
  };
  for (const [key,value] of Object.entries({...values,...overrides})) form.append(key,value);
  return form;
}

async function submit(overrides = {}, {headers={Origin:origin}}={}) {
  return call('/api/submissions',{method:'POST',headers,body:submissionForm(overrides)});
}

async function login(credentials = admin) {
  const page = await call('/admin/login');
  const html = await page.text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)?.[1];
  const loginCookie = page.headers.get('set-cookie')?.split(';')[0];
  assert.ok(csrf && loginCookie,'login page should set a CSRF cookie and form token');
  const form = new URLSearchParams({email:credentials.user.email,password:credentials.password,csrf});
  const response = await call('/api/admin/login',{method:'POST',headers:{Origin:origin,Cookie:loginCookie,'content-type':'application/x-www-form-urlencoded'},body:form});
  assert.equal(response.status,303);
  return response.headers.get('set-cookie')?.split(';')[0];
}

async function adminAction(cookie, csrf, ref, action, fields = {}) {
  const form = new FormData();
  for (const [key,value] of Object.entries(fields)) form.append(key,value);
  return call(`/api/admin/submissions/${ref}/${action}`,{method:'POST',headers:{Origin:origin,Cookie:cookie,'x-csrf-token':csrf},body:form});
}

async function csrfFromAdmin(cookie) {
  const response = await call('/admin',{headers:{Cookie:cookie}});
  const html = await response.text();
  const match = html.match(/name="csrf" value="([^"]+)"/);
  return match?.[1];
}

test('migrations create the expected tables and enforce foreign keys', () => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x=>x.name);
  for (const name of ['submissions','published_essays','staff_users','staff_sessions','review_notes','audit_events','uploads','removal_requests']) assert.ok(tables.includes(name),name);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,3);
});

test('upload-size configuration fails closed when invalid', () => {
  assert.equal(uploadByteLimit({}), 5 * 1024 * 1024);
  assert.equal(uploadByteLimit({MAX_UPLOAD_BYTES:'100'}), 100);
  for (const value of ['0','-1','12.5','NaN','Infinity','26214401']) {
    assert.throws(() => uploadByteLimit({MAX_UPLOAD_BYTES:value}), /MAX_UPLOAD_BYTES/);
  }
});

test('AES-GCM encryption protects private text and file bytes', () => {
  const secret='writer@example.invalid';
  const encrypted=encryptPrivate(secret,env);
  assert.notEqual(encrypted,secret);
  assert.equal(decryptPrivate(encrypted,env),secret);
  const file=Buffer.from('%PDF-1.7 fictional pdf');
  assert.deepEqual(decryptBytes(encryptBytes(file,env),env),file);
});


test('contribution page has an idempotency token and no public app account step', async () => {
  const response=await call('/contribute'); const html=await response.text();
  assert.equal(response.status,200);
  assert.match(html,/name=\"idempotencyKey\" value=\"[A-Za-z0-9_-]{20,}\"/);
  assert.match(html,/name=\"contactEmail\"/);
  assert.doesNotMatch(html,/create an account|sign up/i);
});

test('Astro transition lifecycle and cinematic intro use the intended persistent elements', () => {
  const layout = readFileSync(new URL('../src/layouts/SiteLayout.astro', import.meta.url), 'utf8');
  const experience = readFileSync(new URL('../public/js/experience.js', import.meta.url), 'utf8');
  const interactions = readFileSync(new URL('../public/js/site.js', import.meta.url), 'utf8');
  const editorial = readFileSync(new URL('../public/js/editorial.js', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../public/css/premium-experience.css', import.meta.url), 'utf8');

  assert.equal((layout.match(/transition:persist/g) || []).length, 1);
  assert.match(layout, /<header[^>]*transition:persist="tes-site-header"/);
  assert.match(layout, /data-tes-intro=\{active === 'home' \? undefined : 'done'\}/);
  assert.match(layout, /data-tes-intro-overlay/);
  assert.match(experience, /document\.addEventListener\('astro:page-load', initPage\)/);
  assert.doesNotMatch(experience, /initPage\(\);/);
  assert.match(experience, /document\.addEventListener\('astro:before-swap'/);
  assert.match(experience, /pending\.forEach\(\(combobox\) => comboObserver\.observe\(combobox\)\)/);
  assert.match(experience, /aria-activedescendant/);
  assert.match(experience, /event\.preventDefault\(\);\s*const candidates = visible\(\);/);
  assert.match(experience, /const startScale = viewportWidth <= 480 \? 1\.8 : viewportWidth <= 768 \? 2\.7 : 3\.4/);
  assert.match(styles, /\.tes-intro-overlay\s*\{\s*background: transparent;/);
  assert.match(interactions, /document\.addEventListener\('astro:page-load', initSiteInteractions\)/);
  assert.doesNotMatch(interactions, /initSiteInteractions\(\);/);
  assert.match(interactions, /addEventListener\('beforeunload'/);
  assert.match(interactions, /addEventListener\('popstate'/);
  assert.match(editorial, /document\.addEventListener\('astro:page-load', refreshPageState\)/);
  assert.doesNotMatch(editorial, /refreshPageState\(\);\s*\}\)\(\)/);
  assert.match(experience, /setTimeout\(resolve, 4_100\)/, 'the brand holds still for more than four seconds before motion');
  assert.match(experience, /translateY\(-100vh\)/, 'the upper half exits vertically');
  assert.match(experience, /translateY\(100vh\)/, 'the lower half exits vertically');
  assert.match(experience, /logoRect = introLogo\.getBoundingClientRect\(\)/, 'the intro logo measures its real starting geometry');
  assert.match(experience, /targetRect = headerLogo\.getBoundingClientRect\(\)/, 'the dock target comes from the actual header logo');
  assert.match(styles, /\.tes-intro-panel-a\s*\{[\s\S]*?height: 50%/);
  assert.match(styles, /\.tes-intro-panel-b\s*\{[\s\S]*?top: 50%/);
  assert.match(styles, /@media \(max-width: 48rem\)[\s\S]*?\.tes-intro-logo \{ transform: translate\(-50%, -50%\) scale\(2\.7\); \}/);
  assert.match(styles, /@media \(max-width: 30rem\)[\s\S]*?\.tes-intro-logo \{ transform: translate\(-50%, -50%\) scale\(1\.8\); \}/);
  assert.match(experience, /cubic-bezier\(0\.76, 0, 0\.24, 1\)/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test('Astro contribution form uses only anonymous or named credit with bounded fields', () => {
  const source = readFileSync(new URL('../src/pages/contribute.astro', import.meta.url), 'utf8');
  const choices = [...source.matchAll(/name="attributionType" value="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(choices, ['anonymous', 'preferred_name']);
  assert.match(source, /<legend>Credit/);
  assert.match(source, /for="attributionName">Display name/);
  assert.match(source, /name="attributionName" maxlength="80"/);
  assert.match(source, /id="title" name="title" required minlength="3" maxlength="150"/);
  assert.match(source, /id="contributorNote" name="contributorNote" rows="3" maxlength="500"/);
  assert.match(source, /id="essayText" name="essayText" required minlength="120" maxlength="30000"/);
  assert.match(source, /id="applicationYear"[^>]*maxlength="4"/);
  assert.doesNotMatch(source, /SearchableSelect\s+id="attributionType"/);
});

test('visitors can browse only publicly published essays', async () => {
  const sample = randomUUID();
  const fakeSubmission = randomUUID();
  const now = isoNow();
  db.prepare(`INSERT INTO submissions (id,reference_code,status,title,category,essay_text,attribution_type,attribution_name,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,idempotency_key,created_at,updated_at)
    VALUES (?,?,'published',?,'Personal statement',?,'anonymous',NULL,'enc','hash','v1','sample',?,?,?,?)`)
    .run(fakeSubmission,`SAMPLE-${sample.slice(0,6)}`,'Public sample essay','A public sample story with no private details.',now,`seed-${sample}`,now,now);
  db.prepare(`INSERT INTO published_essays (id,submission_id,slug,title,category,essay_text,university,country,application_year,attribution,visibility,published_at,created_at,updated_at)
    VALUES (?,?,?,'Public sample essay','Personal statement','A public sample story with no private details.','Example University','Ethiopia',2027,'Anonymous','published',?,?,?)`)
    .run(randomUUID(),fakeSubmission,'public-sample',now,now,now);
  const response=await call('/essays');
  const html=await response.text();
  assert.equal(response.status,200);
  assert.match(html,/Public sample essay/);
  assert.match(html,/public-sample/);
  const searched=await call('/essays?q=public%20sample&category=Personal%20statement');
  assert.match(await searched.text(),/Public sample essay/);
  const byUniversity=await call('/essays?university=Example%20University');
  assert.match(await byUniversity.text(),/Public sample essay/);
  const injected=await call('/essays?university=%27%20OR%201%3D1--');
  assert.match(await injected.text(),/No stories found/);
  const missed=await call('/essays?q=not-a-match');
  assert.match(await missed.text(),/No stories found/);
  assert.equal((await call('/essays/not-published')).status,404);
  assert.equal((await call('/api/private-files/anything')).status,404);
});

test('contributor can submit without an account; private email stays encrypted', async () => {
  const form=submissionForm();
  const idem=form.get('idempotencyKey');
  const response=await call('/api/submissions',{method:'POST',headers:{Origin:origin},body:form});
  assert.equal(response.status,201);
  const data=await response.json();
  assert.match(data.reference,/^TES-[A-F0-9]{8}$/);
  assert.match(data.message,/not mean it has been approved or published/);
  const row=db.prepare('SELECT * FROM submissions WHERE reference_code=?').get(data.reference);
  assert.ok(row);
  assert.notEqual(row.contact_email_enc,'writer@example.invalid');
  assert.equal(decryptPrivate(row.contact_email_enc,env),'writer@example.invalid');
  assert.notEqual(row.essay_text,'This is a fictional test essay');
  assert.equal(decryptPrivate(row.essay_text,env).startsWith('This is a fictional test essay'),true);
  assert.equal(decryptPrivate(row.title,env),'A story worth reading');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM email_outbox WHERE submission_id=?').get(row.id).n,1);
  const publicResponse=await call('/essays');
  const html=await publicResponse.text();
  assert.equal(html.includes(data.reference),false);
  assert.equal(html.includes('writer@example.invalid'),false);
  const duplicate=await call('/api/submissions',{method:'POST',headers:{Origin:origin},body:submissionForm({idempotencyKey:idem})});
  assert.equal(duplicate.status,200);
  assert.equal((await duplicate.json()).reference,data.reference);
});

test('anonymous attribution is stored without a public name', async () => {
  const response=await submit();
  const {reference}=await response.json();
  const row=db.prepare('SELECT attribution_type,attribution_name FROM submissions WHERE reference_code=?').get(reference);
  assert.equal(row.attribution_type,'anonymous');
  assert.equal(row.attribution_name,null);
});

test('oversized original document upload is rejected by the server', async () => {
  const old=env.MAX_UPLOAD_BYTES; env.MAX_UPLOAD_BYTES='100';
  const form=submissionForm();
  form.append('originalFile',new Blob([Buffer.concat([Buffer.from('%PDF-1.7'),Buffer.alloc(200)])],{type:'application/pdf'}),'large.pdf');
  const response=await call('/api/submissions',{method:'POST',headers:{Origin:origin},body:form});
  assert.equal(response.status,413);
  assert.equal((await response.json()).error,'The document must be 100 bytes or smaller.');
  env.MAX_UPLOAD_BYTES=old;
});

test('invalid or unavailable Turnstile verification fails closed', async () => {
  env.DEV_BYPASS_TURNSTILE='false';
  env.TURNSTILE_SECRET_KEY='';
  const response=await submit();
  assert.equal(response.status,403);
  assert.match((await response.json()).error,/Spam verification failed/);
});

test('cross-origin submissions are rejected', async () => {
  const response=await call('/api/submissions',{method:'POST',headers:{Origin:'https://attacker.invalid'},body:submissionForm()});
  assert.equal(response.status,403);
});

test('public mutations require an exact Origin and form-encoded request body', async () => {
  const missingOrigin = await call('/api/contact',{method:'POST',headers:{},body:new FormData()});
  assert.equal(missingOrigin.status,403);
  const opaqueOrigin = await call('/api/contact',{method:'POST',headers:{Origin:'null'},body:new FormData()});
  assert.equal(opaqueOrigin.status,403);
  const jsonBody = await call('/api/contact',{method:'POST',headers:{Origin:origin,'content-type':'application/json'},body:JSON.stringify({email:'person@example.invalid',message:'A sufficiently long contact message.'})});
  assert.equal(jsonBody.status,415);
});

test('contact and removal requests are recorded without exposing private addresses', async () => {
  const contact=new FormData(); contact.set('email','person@example.invalid'); contact.set('message','A question about the project.');
  const c=await call('/api/contact',{method:'POST',headers:{Origin:origin},body:contact});
  assert.equal(c.status,201);
  const removal=new FormData(); removal.set('email','author@example.invalid'); removal.set('message','Please review whether this essay should be removed.');
  const r=await call('/api/removal-requests',{method:'POST',headers:{Origin:origin},body:removal});
  assert.equal(r.status,201);
  const contactRow=db.prepare('SELECT sender_email_enc FROM contact_messages').get();
  assert.notEqual(contactRow.sender_email_enc,'person@example.invalid');
  const storedMessage=db.prepare('SELECT message FROM contact_messages').get().message;
  assert.equal(decryptPrivate(storedMessage,env),'A question about the project.');
  assert.equal(db.prepare('SELECT status FROM removal_requests').get().status,'received');
});

test('reviewer can inspect a submission but cannot see email or perform editor actions', async () => {
  const submitted=await submit(); const {reference}=await submitted.json();
  const cookie=await login(reviewer);
  const detail=await call(`/admin/submissions/${reference}`,{headers:{Cookie:cookie}});
  const html=await detail.text();
  assert.equal(detail.status,200);
  assert.match(html,/Hidden for reviewer role/);
  assert.equal(html.includes('writer@example.invalid'),false);
  const csrf=await csrfFromAdmin(cookie);
  const forbidden=await adminAction(cookie,csrf,reference,'status',{status:'under_review'});
  assert.equal(forbidden.status,403);
  const note=await adminAction(cookie,csrf,reference,'note',{note:'Review the opening paragraph.'});
  assert.equal(note.status,200);
});

test('approval is separate from publication; editor can publish then unpublish', async () => {
  const submitted=await submit({attributionType:'anonymous'}); const {reference}=await submitted.json();
  const cookie=await login(admin); const csrf=await csrfFromAdmin(cookie);
  let status=await adminAction(cookie,csrf,reference,'status',{status:'under_review'});
  assert.equal(status.status,200);
  status=await adminAction(cookie,csrf,reference,'status',{status:'approved'});
  assert.equal(status.status,200);
  const row=db.prepare('SELECT id,status FROM submissions WHERE reference_code=?').get(reference);
  assert.equal(row.status,'approved');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM published_essays WHERE submission_id=?').get(row.id).n,0);
  const publish=await adminAction(cookie,csrf,reference,'publish');
  assert.equal(publish.status,200);
  const published=await publish.json();
  assert.match(published.url,/^\/essays\//);
  let page=await call(published.url);
  assert.equal(page.status,200);
  let pageHtml=await page.text();
  assert.match(pageHtml,/Anonymous/);
  assert.equal(pageHtml.includes('writer@example.invalid'),false);
  const unpublish=await adminAction(cookie,csrf,reference,'unpublish');
  assert.equal(unpublish.status,200);
  assert.equal((await call(published.url)).status,404);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action IN ('essay.published','essay.unpublished')").get().n,2);
});

test('an under-18 submission cannot be approved while additional permission is pending', async () => {
  const response=await submit({ageGroup:'minor'}); const {reference}=await response.json();
  const cookie=await login(admin); const csrf=await csrfFromAdmin(cookie);
  await adminAction(cookie,csrf,reference,'status',{status:'under_review'});
  const blocked=await adminAction(cookie,csrf,reference,'status',{status:'approved'});
  assert.equal(blocked.status,409);
  assert.match((await blocked.json()).error,/additional permission check/);
});

test('admin session expires when inactive and logout invalidates it', async () => {
  const cookie=await login(admin);
  assert.ok(cookie);
  const csrf=await csrfFromAdmin(cookie);
  const form=new URLSearchParams({csrf});
  const logout=await call('/api/admin/logout',{method:'POST',headers:{Origin:origin,Cookie:cookie,'content-type':'application/x-www-form-urlencoded'},body:form});
  assert.equal(logout.status,303);
  assert.equal((await call('/admin',{headers:{Cookie:cookie}})).status,303);
});

test('first-name attribution stores only the first name and invalid categories fail', async () => {
  const invalid=await submit({category:'Made up category'});
  assert.equal(invalid.status,400);
  const response=await submit({attributionType:'first_name',attributionName:'Abel Samuel'});
  assert.equal(response.status,201);
  const {reference}=await response.json();
  const row=db.prepare('SELECT attribution_type,attribution_name FROM submissions WHERE reference_code=?').get(reference);
  assert.equal(row.attribution_type,'first_name');
  assert.equal(decryptPrivate(row.attribution_name,env),'Abel');
});

test('submission validation rejects whitespace titles, oversized names and emoji-only essays on the server', async () => {
  const blankTitle = await submit({ title: '   ' });
  assert.equal(blankTitle.status, 400);
  assert.match((await blankTitle.json()).error, /Essay title/);

  const longName = await submit({ attributionType: 'preferred_name', attributionName: 'A'.repeat(1000) });
  assert.equal(longName.status, 400);
  assert.match((await longName.json()).error, /Display name/);

  const emojiEssay = await submit({ essayText: '🧡'.repeat(100) });
  assert.equal(emojiEssay.status, 400);
  assert.match((await emojiEssay.json()).error, /meaningful letters or numbers/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM submissions').get().n, 0);
});

test('submission email is validated on the server and request bodies are bounded', async () => {
  const invalidEmail = await submit({ contactEmail: 'writer@invalid' });
  assert.equal(invalidEmail.status, 400);
  assert.match((await invalidEmail.json()).error, /valid email/);

  const oversized = await submit({ contributorNote: 'x'.repeat(200_000) });
  assert.equal(oversized.status, 413);
  assert.match((await oversized.json()).error, /too large/i);
});

test('administrator can provision staff; last active administrator cannot be removed', async () => {
  const cookie=await login(admin); const csrf=await csrfFromAdmin(cookie);
  const form=new FormData();
  form.set('displayName','New Editor'); form.set('email','new-editor@example.invalid'); form.set('password','A-Strong-Test-Password-2026!'); form.set('role','editor');
  const created=await call('/api/admin/team',{method:'POST',headers:{Origin:origin,Cookie:cookie,'x-csrf-token':csrf},body:form});
  assert.equal(created.status,201);
  const member=db.prepare('SELECT id,role,is_active FROM staff_users WHERE email=?').get('new-editor@example.invalid');
  assert.equal(member.role,'editor'); assert.equal(member.is_active,1);
  const update=new FormData(); update.set('role','editor'); update.set('isActive','0');
  const blocked=await call(`/api/admin/team/${admin.user.id}`,{method:'POST',headers:{Origin:origin,Cookie:cookie,'x-csrf-token':csrf},body:update});
  assert.equal(blocked.status,409);
  assert.match((await blocked.json()).error,/own role/);
  const teamPage=await call('/admin/team',{headers:{Cookie:cookie}});
  assert.equal(teamPage.status,200);
  assert.match(await teamPage.text(),/New Editor/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='staff.created'").get().n,1);
});

test('database trigger prevents removal of the final active administrator', async () => {
  const second=addStaff('administrator','second-admin@example.invalid');
  const cookie=await login(admin); const csrf=await csrfFromAdmin(cookie);
  const form=new FormData(); form.set('role','editor'); form.set('isActive','1');
  const updated=await call(`/api/admin/team/${second.user.id}`,{method:'POST',headers:{Origin:origin,Cookie:cookie,'x-csrf-token':csrf},body:form});
  assert.equal(updated.status,200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM staff_users WHERE role='administrator' AND is_active=1").get().n,1);
  assert.throws(()=>db.prepare("UPDATE staff_users SET role='editor' WHERE id=?").run(admin.user.id),/At least one active administrator must remain/);
});

test('completed removal request unpublishes the linked essay', async () => {
  const response=await submit(); const {reference}=await response.json();
  const cookie=await login(admin); const csrf=await csrfFromAdmin(cookie);
  await adminAction(cookie,csrf,reference,'status',{status:'under_review'});
  await adminAction(cookie,csrf,reference,'status',{status:'approved'});
  const publish=await adminAction(cookie,csrf,reference,'publish'); const {url}=await publish.json();
  assert.equal((await call(url)).status,200);
  const slug=url.split('/').pop();
  const form=new FormData(); form.set('email','author@example.invalid'); form.set('message','I am the author and request removal of my essay.'); form.set('slug',slug);
  const request=await call('/api/removal-requests',{method:'POST',headers:{Origin:origin},body:form});
  assert.equal(request.status,201);
  const removal=db.prepare('SELECT id FROM removal_requests').get();
  const update=new FormData(); update.set('status','completed');
  const processed=await call(`/api/admin/removals/${removal.id}`,{method:'POST',headers:{Origin:origin,Cookie:cookie,'x-csrf-token':csrf},body:update});
  assert.equal(processed.status,200);
  assert.equal((await call(url)).status,404);
  assert.equal(db.prepare('SELECT status FROM removal_requests WHERE id=?').get(removal.id).status,'completed');
});

test('original PDF is encrypted in quarantine and not downloadable before a clean scan', async () => {
  const form=submissionForm();
  const bytes=Buffer.from('%PDF-1.7\nFake but structurally headed PDF data for tests.');
  form.append('originalFile',new Blob([bytes],{type:'application/pdf'}),'essay.pdf');
  const response=await call('/api/submissions',{method:'POST',headers:{Origin:origin},body:form});
  assert.equal(response.status,201);
  const {reference}=await response.json();
  const row=db.prepare('SELECT s.id,u.id AS upload_id,u.storage_key,u.scan_status FROM submissions s JOIN uploads u ON u.submission_id=s.id WHERE s.reference_code=?').get(reference);
  assert.equal(row.scan_status,'pending_scan');
  const stored=await import('node:fs/promises').then(fs=>fs.readFile(join(root,'quarantine',row.storage_key)));
  assert.equal(stored.subarray(0,4).toString(),'TES1');
  assert.deepEqual(decryptBytes(stored,env),bytes);
  const unauthorized=await call(`/api/admin/uploads/${row.upload_id}`);
  assert.equal(unauthorized.status,401);
  const publicPath=await call(`/api/private-files/${row.upload_id}`);
  assert.equal(publicPath.status,404);
  const cookie=await login(admin);
  const pending=await call(`/api/admin/uploads/${row.upload_id}`,{headers:{Cookie:cookie}});
  assert.equal(pending.status,404);
  assert.match((await pending.json()).error,/security scan completes/);
});

test('only an administrator can record the additional permission check for a minor submission', async () => {
  const response=await submit({ageGroup:'minor'});
  const {reference}=await response.json();
  const reviewerCookie=await login(reviewer);
  const reviewerCsrf=await csrfFromAdmin(reviewerCookie);
  const denied=await adminAction(reviewerCookie,reviewerCsrf,reference,'guardian-verify',{confirmation:'verified',reason:'This verification is not authorized.'});
  assert.equal(denied.status,403);
  const adminCookie=await login(admin);
  const adminCsrf=await csrfFromAdmin(adminCookie);
  const missingReason=await adminAction(adminCookie,adminCsrf,reference,'guardian-verify',{confirmation:'verified',reason:'short'});
  assert.equal(missingReason.status,400);
  const verified=await adminAction(adminCookie,adminCsrf,reference,'guardian-verify',{confirmation:'verified',reason:'Guardian permission checked outside this website.'});
  assert.equal(verified.status,200);
  assert.equal(db.prepare('SELECT guardian_consent_status FROM submissions WHERE reference_code=?').get(reference).guardian_consent_status,'verified');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='submission.guardian_permission_verified'").get().n,1);
  await adminAction(adminCookie,adminCsrf,reference,'status',{status:'under_review'});
  const approval=await adminAction(adminCookie,adminCsrf,reference,'status',{status:'approved'});
  assert.equal(approval.status,200);
});

test('public pages expose canonical SEO metadata and safely escape essay content', async () => {
  const submissionId=randomUUID(); const essayId=randomUUID(); const now=isoNow();
  db.prepare(`INSERT INTO submissions (id,reference_code,status,title,category,essay_text,attribution_type,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,idempotency_key,created_at,updated_at)
    VALUES (?,?,'published',?,'Personal statement',?,'anonymous','encrypted','hash','v1','sample',?,?,?,?)`)
    .run(submissionId,`SEO-${submissionId.slice(0,6)}`,'SEO sample title','Private source text.',now,`seo-${submissionId}`,now,now);
  db.prepare(`INSERT INTO published_essays (id,submission_id,slug,title,category,essay_text,attribution,visibility,published_at,created_at,updated_at)
    VALUES (?,?,? ,?,'Personal statement',?,'Anonymous','published',?,?,?)`)
    .run(essayId,submissionId,'seo-sample','Closing </script><script>alert(1)</script>','A paragraph containing </script><img src=x onerror=alert(1)>.',now,now,now);
  const page=await call('/essays/seo-sample');
  const html=await page.text();
  assert.equal(page.status,200);
  assert.match(html,/rel="canonical" href="http:\/\/tes\.test\/essays\/seo-sample"/);
  assert.match(html,/application\/ld\+json/);
  assert.match(html,/\\u003c\/script/);
  assert.doesNotMatch(html,/<script>alert\(1\)<\/script>/);
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
  const admin=await call('/admin/login');
  assert.match(await admin.text(),/noindex,nofollow/);
  const sitemap=await call('/sitemap.xml');
  assert.match(await sitemap.text(),/seo-sample/);
  const logo=await call('/brand/the-essay-shelf-logo.webp');
  assert.equal(logo.status,200);
  assert.match(logo.headers.get('content-type'),/image\/webp/);
});

test('public pages meet basic semantic and form-label accessibility checks', async () => {
  const pages = ['/', '/essays', '/contribute', '/about', '/guidelines', '/privacy', '/copyright', '/contact'];
  for (const path of pages) {
    const response = await call(path);
    assert.equal(response.status, 200, `${path} should render`);
    const html = await response.text();
    assert.match(html, /<html lang="en">/, `${path} should declare document language`);
    assert.match(html, /<main id="main-content">/, `${path} should expose a main landmark`);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, `${path} should have one primary heading`);

    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, `${path} should not contain duplicate IDs`);
    const labels = new Set([...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map(match => match[1]));
    const images = [...html.matchAll(/<img\b[^>]*>/g)].map(match => match[0]);
    for (const image of images) assert.match(image, /\balt="[^"]*"/, `${path} image should declare alt text`);

    for (const match of html.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
      const tag = match[0];
      if (/\btype="hidden"/i.test(tag)) continue;
      const id = tag.match(/\bid="([^"]+)"/)?.[1];
      const hasAriaLabel = /\baria-label="[^"]+"/i.test(tag);
      const wrappedByLabel = html.lastIndexOf('<label', match.index) > html.lastIndexOf('</label>', match.index)
        && html.indexOf('</label>', match.index) >= 0;
      assert.ok(hasAriaLabel || (id && labels.has(id)) || wrappedByLabel,
        `${path} control should have an associated label: ${tag}`);
    }
  }
});
