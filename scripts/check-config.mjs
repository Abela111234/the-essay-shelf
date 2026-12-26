import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const read = (file) => readFile(resolve(root, file), 'utf8');

const pkg = JSON.parse(await read('package.json'));
const astro = await read('astro.config.mjs');
const cfConfig = await read('cloudflare.config.ts');
const ignore = await read('.gitignore');
const layout = await read('src/layouts/SiteLayout.astro');
const brandMark = await read('src/components/BrandMark.astro');
const middleware = await read('src/middleware.ts');
const staticHeaders = await read('public/_headers');
const apiRoute = await read('src/pages/api/[...path].ts');
const adminRoute = await read('src/pages/admin/[...path].ts');
const worker = await read('worker/index.mjs');
const accessSource = await read('worker/access.mjs');
const workerCrypto = await read('worker/crypto.mjs');
const robots = await read('src/pages/robots.txt.ts');
const envTypes = await read('src/env.d.ts');
const matchingConstants = await read('src/matching-constants.mjs');
const matchPage = await read('src/pages/match.astro');
const matchingService = await read('worker/matching.mjs');
const matchingRender = await read('src/render.mjs');
const homepage = await read('src/pages/index.astro');
const poetcore = await read('public/css/poetcore.css');
const contactPage = await read('src/pages/contact.astro');
const copyrightPage = await read('src/pages/copyright.astro');

check(pkg.engines?.node === '>=22.23.4', 'Node minimum must match Astro 7.5 and cf CLI requirements.');
check(pkg.dependencies?.astro === '7.5.2', 'Astro must be pinned to the reviewed 7.5.2 version.');
check(pkg.dependencies?.['@astrojs/cloudflare'] === '15.0.0', 'Cloudflare adapter must be pinned to v15.');
check(pkg.devDependencies?.cf === '1.4.0', 'Cloudflare CLI must be pinned to the version that supports native rate-limit bindings.');
check(astro.includes("output: 'server'") && astro.includes('adapter: cloudflare('), 'Astro must use SSR with the Cloudflare adapter.');
check(astro.includes("runtime: 'cloudflare-binding'") || astro.includes("runtime: 'passthrough'"), 'Astro image runtime must be explicit.');
check(!pkg.devDependencies?.wrangler, 'The v15 project must not retain the obsolete Wrangler CLI dependency.');
check(!cfConfig.match(/(DATA_ENCRYPTION_KEY|EMAIL_HASH_KEY|TURNSTILE_SECRET_KEY|RESEND_API_KEY)\s*:/), 'Cloudflare secrets must not appear in cloudflare.config.ts.');
check(cfConfig.includes('bindings.d1('), 'Cloudflare D1 binding is missing.');
check(cfConfig.includes('bindings.rateLimit('), 'Submission and matching must have native Workers rate-limit bindings.');
check(!cfConfig.includes("scope: 'global'"), 'Do not require Cloudflare accounts to have global rate-limit scope access; retain the D1 fallback as the second layer.');
check(cfConfig.includes("namespace: '867530901'") && cfConfig.includes("namespace: '867530902'"), 'Public write and matching endpoints must use separate stable rate-limit namespaces.');
check(worker.includes('enforceEdgeRateLimit') && worker.includes('SUBMISSION_RATE_LIMITER') && worker.includes('MATCHING_RATE_LIMITER'), 'Submission and matching endpoints must enforce native rate limiting.');
check(worker.includes("verifyTurnstile(String(form.get('cf-turnstile-response') || ''), request, env, 'tes_match')"), 'The matching endpoint must verify Turnstile server-side with its own action.');
check(worker.includes('result.action !== expectedAction') && worker.includes('result.hostname !== hostname'), 'Turnstile verification must validate its expected action and hostname.');
check(worker.includes('const PUBLIC_FORM_SCHEMAS = Object.freeze({') && worker.includes('function assertPublicFormSchema(form, schemaName)'), 'Public write endpoints must use explicit server-side input schemas.');
check(worker.includes("assertPublicFormSchema(form, 'submission')") && worker.includes("assertPublicFormSchema(form, 'matching')") && worker.includes("assertPublicFormSchema(form, 'contact')") && worker.includes("assertPublicFormSchema(form, 'removal')"), 'Every public write endpoint must apply its named input schema.');
for (const action of ['tes_contribute','tes_match','tes_contact','tes_removal']) {
  check(worker.includes(`'${action}'`) || worker.includes(`"${action}"`) || matchingRender.includes(`"${action}"`), `Expected Turnstile action ${action} must be wired in the public form flow.`);
}
check(homepage.includes("await import('@elementalfx/fluid')") && homepage.includes("createFluid(hero"), 'Fluid simulation must lazy-load on the homepage hero only.');
check(!homepage.includes("import { createFluid } from '@elementalfx/fluid'"), 'Fluid simulation must not statically load on every route.');
check(homepage.includes('prefers-reduced-motion: reduce') && homepage.includes('(pointer: coarse)') && homepage.includes('deviceMemory'), 'Fluid simulation must disable itself for reduced-motion and constrained/mobile devices.');
check(homepage.includes('fluid.pause()') && homepage.includes('fluid.splat(') && poetcore.includes('pointer-events: none !important'), 'Fluid simulation must be pointer-triggered and visually non-interactive.');
check(pkg.dependencies?.['@elementalfx/fluid'] === '0.1.1', 'Homepage fluid simulation must use the reviewed @elementalfx/fluid 0.1.1 package.');
check(poetcore.includes('--poet-terracotta: #A34F36') && poetcore.includes('--poet-marigold: #D9A441') && poetcore.includes('--poet-rose: #96586B') && poetcore.includes('--poet-moss: #5B713F'), 'The Poetcore palette and category accent colors must remain explicit.');
check(contactPage.includes('data-action="tes_contact"') && copyrightPage.includes('data-action="tes_removal"'), 'Dedicated contact and rights pages must carry the right Turnstile action widgets.');
check(matchingRender.includes('key === \'copyright\'') && matchingRender.includes('id="removal-form"') && matchingRender.includes('tes_removal'), 'Worker fallback copyright must retain the protected rights-request form.');
check(cfConfig.includes("defineConfig(({ mode, isPreview })"), 'Development, staging and production must use explicit cf modes and preview context.');
check(cfConfig.includes("mode === 'development'") && cfConfig.includes("dev: { remote: environment !== 'development' }"), 'Ordinary development must stay local; explicit staging and authenticated production operations may use remote matching services.');
check(cfConfig.includes('DB: bindings.d1(') && cfConfig.includes("dev: { remote: environment === 'staging' }"), 'D1 must remain local except for explicit staging sessions.');
check(cfConfig.includes("databaseId: process.env.TES_STAGING_D1_DATABASE_ID ?? 'b1c41bcd-9cac-4096-850a-6de6a8c613f4'"), 'The staging Worker must bind to the already-provisioned staging D1 database without requiring a local .env file.');
check(cfConfig.includes('PUBLIC_INDEXING_ENABLED'), 'Indexing must be controlled by an explicit deployment mode variable.');
check(layout.includes("{ href: '/match', label: 'Find essays', key: 'match' }"), 'The anonymous essay matching page must be discoverable from the main navigation.');
check(cfConfig.includes("publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'https://the-essay-shelf-staging.abelsamuel835.workers.dev'"), 'Staging public base URL must match the deployed staging Worker so same-origin API requests pass the origin check.');
check(envTypes.includes('PUBLIC_INDEXING_ENABLED: string'), 'Worker environment types must include the indexing flag.');
check(envTypes.includes('ESSAY_EMBEDDING_ENABLED: string') && !envTypes.includes('ESSAY_MATCHING_ENABLED: string') && envTypes.includes('AI?: WorkersAiBinding') && envTypes.includes('ESSAY_VECTORS?: VectorizeIndex'), 'Worker environment types must expose guarded AI/Vectorize bindings and the embedding-only feature flag.');
check(cfConfig.includes("vectorizeIndexName: undefined") && cfConfig.includes("vectorizeIndexName: 'tes-essay-matching-staging'") && cfConfig.includes("vectorizeIndexName: 'tes-essay-matching-production'"), 'Matching indexes must be separated by environment and absent in ordinary development.');
check(cfConfig.includes('bindings.ai(') && cfConfig.includes('bindings.vectorize('), 'Workers AI and Vectorize bindings must use the cf/config binding API.');
check(cfConfig.includes('defineConfig(({ mode, isPreview })') && cfConfig.includes('const matchingBindings = !isPreview && settings.vectorizeIndexName'), 'Build-time preview workers must omit remote-only AI and Vectorize bindings.');
check(pkg.scripts?.['cf:build'] === 'cf build --mode development', 'Routine CI builds must use the offline development bindings.');
check(!cfConfig.includes('ESSAY_MATCHING_ENABLED') && matchingService.includes('isMatchingFeatureEnabled') && matchPage.includes('turnstileSecretConfigured'), 'Reader matching must use runtime collection/resource/Turnstile readiness checks rather than a manually toggled flag.');
check(pkg.scripts?.['cf:vectorize:create:staging']?.includes('tes-essay-matching-staging') && pkg.scripts?.['cf:vectorize:create:production']?.includes('tes-essay-matching-production'), 'Explicit per-environment Vectorize index setup commands are required.');
check(matchingConstants.includes("MATCHING_MODEL_ID = '@cf/baai/bge-base-en-v1.5'") && matchingConstants.includes('MATCHING_VECTOR_DIMENSIONS = 768') && matchingConstants.includes("MATCHING_VECTOR_METRIC = 'cosine'"), 'The embedding model and Vectorize index configuration must match the 768-dimensional BGE base model.');
check(matchingConstants.includes('MATCHING_MAX_INPUT_TOKENS = 512') && matchingConstants.includes('MATCHING_MAX_THEME_TAGS = 13') && matchingConstants.includes('MATCHING_MIN_PUBLISHED_ESSAYS = 40') && matchingConstants.includes('MATCHING_MIN_SIMILARITY = 0.55'), 'The matching input limit, controlled taxonomy size, 40-essay gate and similarity threshold must remain explicit.');
check(matchingService.includes("embedding_status IS NULL OR embedding_status='pending'") && matchingService.includes('embedding_attempts < ?') && matchingService.includes('embedding_claim_token'), 'The embedding queue must backfill legacy rows, bound retries and claim work safely.');
check(matchingService.includes("visibility='published' AND embedding_status='embedded'"), 'Search results must be revalidated against currently published embedded essays.');
check(matchingRender.includes('id="matching-form"') && matchingRender.includes('This text is used for one search, then discarded.') && matchingRender.includes('browser storage') && matchPage.includes('This text is used for one search, then discarded.'), 'The public matching page must state that reader descriptions are used once and never saved to account, browser storage or the essay collection.');
check(cfConfig.includes("triggers.scheduled({ schedule: '*/5 * * * *' })") && cfConfig.includes("environment !== 'development' && !isPreview"), 'Only non-development, non-preview environments should schedule embedding work.');
check(cfConfig.includes("ESSAY_EMBEDDING_ENABLED: bindings.text(environment !== 'development' ? 'true' : 'false')"), 'Embedding runs only with explicit remote staging or production bindings, never ordinary local development.');
check(robots.includes("env.PUBLIC_INDEXING_ENABLED === 'true'") && robots.includes('Disallow: /\\n'), 'Non-production robots policy must disallow crawling.');
check(ignore.split(/\r?\n/).includes('.dev.vars') && ignore.split(/\r?\n/).includes('.secrets'), 'Local and deploy secret files must be ignored.');
check(ignore.split(/\r?\n/).includes('.dev.vars.*'), 'Environment-specific local secret files must be ignored.');
check(brandMark.includes("import emblem from '../assets/brand/tes-bookshelf-emblem.webp'") && brandMark.includes('<svg '), 'BrandMark must use the repository-owned emblem asset in its SVG mark.');
check(brandMark.includes('href={image.src}') && brandMark.includes('width={size} height={size}'), 'BrandMark must use the imported asset and explicit rendered dimensions.');
check(layout.includes('<BrandMark') && layout.includes('image={emblem}') && layout.includes('size={42}'), 'Site layout header and footer must use the sized BrandMark component.');
check(middleware.includes("default-src 'none'") && middleware.includes("object-src 'none'") && middleware.includes("frame-ancestors 'none'"), 'Strict CSP directives are missing.');
check(!middleware.includes("'unsafe-inline'") && !middleware.includes("'unsafe-eval'"), 'CSP must not allow inline scripts or eval.');
check(staticHeaders.includes("Content-Security-Policy: default-src 'none'"), 'Static prerendered assets must receive a strict CSP from public/_headers.');
check(middleware.includes('crypto.getRandomValues'), 'CSP nonces must be generated with Web Crypto.');
check(apiRoute.includes('worker.fetch(request, env, locals.cfContext)'), 'Public API proxy must use Cloudflare Worker handler.');
check(adminRoute.includes('worker.fetch(request, env, locals.cfContext)'), 'Admin proxy must use Cloudflare Worker handler.');
check(worker.includes("default-src 'none'") && worker.includes("img-src 'self'"), 'Worker fallback security headers must use the strict policy.');
check(!/^(?:let|var)\s/m.test(accessSource), 'Access verifier must not retain mutable request/user data in module scope.');
check(!/Math\.random\s*\(/.test(worker + access + workerCrypto), 'Worker security-sensitive code must not use Math.random().');
check(accessSource.includes('cacheTtl: force ? 0 : 1800') && accessSource.includes('cacheEverything: !force'), 'Access JWKS requests must use the platform edge cache and force refresh for unknown key IDs.');
check(worker.includes("'nonce-${nonce}'") && worker.includes('createCspNonce()') && worker.includes('application/ld+json'), 'Worker HTML JSON-LD must use a per-response Web Crypto nonce.');
check(middleware.includes("if (!headers.has('content-security-policy'))"), 'Astro middleware must preserve a stricter Worker CSP when proxying an admin response.');
check(worker.includes('const university =') || worker.includes("university: (url.searchParams.get('university')"), 'Worker browse route must parse university filter.');
check(await access(resolve(root,'database/cloudflare/migrations/0001_initial.sql')).then(()=>true,()=>false), 'D1 initial migration is missing.');
for (const file of ['src/pages/robots.txt.ts','src/pages/sitemap.xml.ts','src/pages/healthz.ts','src/pages/match.astro','src/pages/api/[...path].ts','src/pages/admin/index.ts','src/pages/admin/[...path].ts']) {
  check(await access(resolve(root,file)).then(()=>true,()=>false), `Required Astro route is missing: ${file}`);
}
check(!await access(resolve(root,'wrangler.jsonc')).then(()=>true,()=>false), 'Obsolete wrangler.jsonc should be removed from the v15 cf project.');

if (failures.length) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exitCode=1;
} else {
  console.log('Cloudflare/Astro configuration checks passed (no remote resources were accessed).');
}
