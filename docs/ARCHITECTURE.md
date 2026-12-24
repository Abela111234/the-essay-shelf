# Architecture

## Decision summary

TES is an Astro 7 server-rendered website on Cloudflare Workers. It separates public presentation, data access and editorial operations, while retaining a local Node/SQLite reference adapter for development and regression tests.

### Production components

| Layer | Technology | Responsibility |
|---|---|---|
| Public page framework | Astro 7.5.2 | Server rendering, prerendered information pages, metadata and route composition |
| Cloud runtime | `@astrojs/cloudflare` 15.0.0 + Cloudflare `cf` CLI | Build/development/deployment integration |
| Static assets | Cloudflare Workers Static Assets via Astro adapter | CSS, JavaScript and compiled `astro:assets` image output |
| Application API / editorial backend | `worker/index.mjs` | Submission, contact/removal, staff auth, editorial workflow, audit, outbox and scheduled work |
| Relational database | Cloudflare D1 | Private submissions, staff, public essay projection, notes, audit, outbox and request records |
| Embedding model | Cloudflare Workers AI · `@cf/baai/bge-base-en-v1.5` | Creates 768-dimensional text embeddings from approved public essay content and transient reader descriptions |
| Similarity index | Cloudflare Vectorize | Stores public-essay vectors separately for staging and production; cosine similarity search |
| Staff identity | Cloudflare Access | Authentication boundary, signed JWT assertion and Access policy |
| Bot mitigation | Cloudflare Turnstile | Anonymous contribution verification and server-side Siteverify |
| Transactional email | Resend | Queued notifications through a durable outbox |
| Local reference | Node 22 + SQLite | Local fixture/test adapter only; not production hosting |

## Request flow

```text
Reader browser
  |
  +-- /_astro/*, /css/*, /js/* ----------------> Workers Static Assets
  |
  +-- /, /essays, /essays/:slug ---------------> Astro SSR -> D1 published_essays
  |
  +-- /about, /guidelines, /privacy, ... ------> prerendered Astro HTML
  |
  +-- /contribute -----------------------------> Astro SSR -> Turnstile form settings
  |
  +-- /api/* ----------------------------------> Astro endpoint -> worker/index.mjs -> D1
  |
  +-- /admin* ---------------------------------> Cloudflare Access -> Astro endpoint -> Worker
                                                    |
                                                    +--> Access JWT/JWKS verification
                                                    +--> TES staff role/capability check
                                                    +--> D1 editorial operations + audit
  |
  +-- Cron (every 5 minutes) ------------------> Worker cleanup + encrypted outbox retry -> Resend
```

Astro owns the user-facing page rendering. The API and admin catch-all endpoints delegate to the Worker module. The public API does not return private submission data. Cloudflare Access must protect `/admin*` and `/api/admin/*`; the Worker also independently requires a verified Access identity mapped to an active TES staff record.

## Rendering strategy

- `/about`, `/guidelines`, `/privacy`, `/copyright`, `/contact` and the 404 page are prerendered because they contain no request-specific or database-backed content.
- Homepage, essay library, individual essay, contribution and sitemap routes run server-side because they need live D1 or Worker environment values.
- CSS, JavaScript and brand images are static assets. Astro image assets live under `src/assets/brand` and pass through `astro:assets`. Each `<Image>` declares intrinsic width, height and alternative text; no images bypass the optimizer through `public/`.
- The public library is server-rendered and has no client-side app framework. The mobile navigation uses native `<details>` and requires no JavaScript. A small deferred vanilla JS enhancement is loaded only on interactive pages for contribution feedback/counting, admin actions and long-form reading enhancements.

## Local reference adapter

`src/server.mjs`, `src/app.mjs`, `src/db.mjs` and `src/render.mjs` retain the original Node/SQLite workflow so local tests can execute without Cloudflare credentials. It is not imported by the Worker and is not part of production data access. `node:sqlite` is experimental in the local runtime, so use this adapter as a reference/testing tool only.

## Data boundaries

- `submissions` stores private, unpublished content and contributor metadata. Sensitive free text, contact address and contributor attribution are encrypted in the Worker adapter.
- `published_essays` is a separate public projection. Only explicit publication creates/updates it. Public listing and detail queries require `visibility='published'`.
- `review_notes`, `review_events`, `audit_events`, `email_outbox`, `contact_messages` and `removal_requests` are private operational records.
- No reader account is needed. Contributors submit without accounts. Staff identity comes from Access; TES roles come from the `staff_users` table.

## Query policy

All D1 query text is fixed at authoring time. Request values are supplied through `D1PreparedStatement.bind()`; no user value is interpolated or concatenated into SQL. Search text is length-bounded and SQL LIKE metacharacters are escaped so searches are literal. SQL regression tests include a university-filter injection attempt. Run `npm run audit:d1` to check for SQL template interpolation or assembled where-clause fragments.

## State and workflow

- Submission statuses move through a defined transition map.
- Reviewers can only read submissions assigned to them and add internal notes.
- Editors can assign/review/approve/publish/unpublish.
- Administrators can manage staff, view audit, and record an additional permission check for under-18 submissions.
- Approval does not publish. The publication action writes the distinct public projection and an audit event.
- Removal requests can temporarily move a published submission into `removal_requested`; completing the request unpublishes/withdraws it.
- The last active administrator is protected by an application check and a database trigger.

## Request protection

- D1 request body size is capped before form parsing.
- Public writes require an exact Origin match and server-verified Turnstile on essay submissions.
- HMAC-based rate-limit subjects are derived from trusted Cloudflare client IP headers.
- Admin writes require Access identity, active staff role, exact Origin, and double-submit CSRF token verification.
- Web Crypto is used for random values, AES-GCM private field encryption, HMAC keys and JWT signature verification helpers.
- No per-request data is held in mutable module-level state.
- Strict CSP and security headers are emitted by Astro middleware and by the Worker fallback handler.

## Staging and indexing

`cloudflare.config.ts` uses separate modes:

- `development`: local D1 emulator, no remote binding.
- `staging`: dedicated staging Worker/D1, with remote access only in explicit `--mode staging` development.
- `production`: production Worker/D1 for build/deploy mode.

`PUBLIC_INDEXING_ENABLED` is `false` in development and staging. `robots.txt` disallows the entire non-production site and its sitemap returns no public URLs with `X-Robots-Tag: noindex`. Cloudflare Access should additionally protect the staging hostname. Do not rely on robots as an access-control mechanism.

Anonymous essay matching uses the Workers AI model `@cf/baai/bge-base-en-v1.5` and a 768-dimensional Vectorize index with cosine distance. Staging and production have separate index names: `tes-essay-matching-staging` and `tes-essay-matching-production`. Ordinary development binds neither Workers AI nor Vectorize, because neither service has a local simulator. The `cf:build` script explicitly builds in development mode, so routine CI stays offline; Worker Preview builds also omit the remote-only bindings. Explicit `cf dev --mode staging` and authenticated staging/production deploy commands attach the corresponding remote AI and Vectorize resources. Those commands require Cloudflare authentication; AI inference can incur usage charges. Never point staging at production resources. The deployed production Worker receives only its production bindings.

The `ESSAY_MATCHING_ENABLED` flag is deliberately `false` in every configured mode until the remote indexes exist, their dimensions and metric are confirmed, the public essay corpus has been embedded and reconciled, and the anonymous endpoint has passed its privacy and abuse tests. Binding configuration does not create a Vectorize index. Index creation is a separate, authenticated Cloudflare account action. After signing in with `cf auth login`, an authorized operator can create the isolated indexes with `npm run cf:vectorize:create:staging` and `npm run cf:vectorize:create:production`. Then use the matching authenticated deploy command; `npm run cf:build` is intentionally an offline development build, not a production deployment build. These commands create remote resources; they are not run by CI or ordinary builds. Never use a production binding or index for staging tests.

## Storage boundary

Production document upload is disabled. No original contributor documents are sent to a public URL or stored in the Worker release. The Node reference adapter includes local encrypted quarantine and ClamAV scan gating, but this is not a production scanning service. Add R2 only alongside a real scanner/quarantine workflow, private object keys, authorized download, deletion and retention tests.

## Email

Contributor messages are stored as encrypted outbox intents. Cron processes them with retry/lease behavior and a stable Resend idempotency key. The system does not report delivery until the provider confirms a send. Without the required provider key and verified sender domain, messages remain queued or are reported as unconfigured.

## Architecture validation boundary

The Worker module, D1 schema and route workflows are integration-tested using a D1-compatible SQLite harness. CI additionally runs Astro checks, project tests, configuration/design/SQL audits, the Cloudflare Worker build and the production D1 migrations against a fresh local D1 emulator. These checks do not provision or contact remote Cloudflare resources. Real Cloudflare Access, Turnstile, Resend, Workers AI inference, Vectorize index creation and remote staging/production behavior remain separate verification tasks. No deployment is claimed.


## Security headers on static and dynamic responses

Dynamic Astro/Worker responses receive a per-response nonce policy because they may include a JSON-LD data script or Turnstile integration. Prerendered pages do not execute Astro middleware at request time; Cloudflare serves them from Workers Static Assets. `public/_headers` therefore applies a separate static CSP and browser security-header set to the static path. The static policy allows only same-origin scripts/styles/images/fonts/connections and has no inline-script allowance. Tests inspect both policies.


## Anonymous essay matching

The isolated staging Worker processes public-essay embeddings in batches of five on a five-minute schedule. It embeds title, category, public essay text and editor-assigned metadata with `@cf/baai/bge-base-en-v1.5`, storing 768-dimensional vectors by public essay ID. Existing public essays whose migration state is `NULL` are included in the initial backfill. Inference failures are retried up to three times; editors or administrators can request another attempt from the private submission screen. Short-lived claim tokens prevent overlapping scheduled runs from claiming the same essay; abandoned claims expire. Re-tagging and republishing reset the queue state. Unpublishing and completed removal requests attempt to delete the vector, and every search result is independently checked against D1 before it is returned.

Reader descriptions are bounded, same-origin and rate-limited. They are sent to Workers AI only for the duration of matching and are never stored in D1, logs, audit events or the vector index. Reader matching remains disabled until an explicit feature-flag change and a minimum of 18 successfully indexed public essays. Production embedding remains disabled.
