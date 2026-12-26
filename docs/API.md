# HTTP API

All API errors use JSON `{ "error": "..." }` with an appropriate HTTP status and `Cache-Control: no-store`. Unexpected server details are not returned.

## Public routes

| Method | Path | Purpose | Authentication |
|---|---|---|---|
| GET | `/` | Homepage and latest published essays | Public |
| GET | `/essays` | Search, filters and pagination | Public |
| GET | `/essays/:slug` | One published essay and related essays | Public |
| GET | `/contribute` | Account-free text submission form | Public |
| POST | `/api/submissions` | Submit essay and permission | Exact Origin + native/D1 rate limit + Turnstile (`tes_contribute`) |
| POST | `/api/match` | Find related published essays | Exact Origin + native/D1 rate limit + Turnstile (`tes_match`) |
| POST | `/api/contact` | Submit contact message | Exact Origin + D1 rate limit + Turnstile (`tes_contact`) |
| POST | `/api/removal-requests` | Request essay removal | Exact Origin + D1 rate limit + Turnstile (`tes_removal`) |
| GET | `/sitemap.xml` | Published-only sitemap | Public |
| GET | `/robots.txt` | Search crawler rules | Public |
| GET | `/healthz` | D1 connectivity health check | Public; no private data |

### `POST /api/submissions`

Accepts `multipart/form-data` or URL-encoded text fields, with body bounded to 160 KiB. Production Worker rejects `originalFile` with `415`; production launch is text-only.

Required: `contactEmail`, `title`, `category`, `essayText`, `attributionType`, `consent=yes`, `thirdPartyCheck=yes`, `idempotencyKey`, `cf-turnstile-response`. Optional: `university`, `country`, `applicationYear`, `applicationPrompt`, `contributorNote`, `attributionName`, `website` honeypot.

The Worker first validates the submitted shape against the named contribution schema (field allowlist, single-valued fields, types and length bounds), then applies field-specific semantic checks, returns an existing receipt for a previously accepted idempotency key, applies the native Workers IP rate limit plus the D1 backstop, verifies Turnstile server-side for hostname and `tes_contribute` action, encrypts private values and records consent. A minor submission receives a pending additional-permission state and cannot be approved until an administrator records the permission check. A successful response returns a receipt/reference; it does not mean the essay was approved or published.

Possible statuses: `201` accepted, `400` invalid form, `403` cross-origin/Turnstile failure, `413` body too large, `415` unsupported format/upload, `429` rate limit.

## Contact/removal

- `POST /api/contact`: contact email and message; values are encrypted before persistence. Requires the `tes_contact` Turnstile action and D1 rate limiting.
- `POST /api/removal-requests`: reference/essay link, contact and message; private fields are encrypted. Requires the `tes_removal` Turnstile action and D1 rate limiting. Completing a linked removal request unpublishes the corresponding essay and records an audit event.

## Administrative pages

Cloudflare Access protects `/admin*` and `/api/admin/*`. The Worker verifies the Access JWT and then applies the TES role allowlist. Admin pages are `noindex` and `no-store`.

| Method | Path | Capability | Purpose |
|---|---|---|---|
| GET | `/admin` | `submission:read` | Review queue; reviewer sees assigned items only |
| GET | `/admin/submissions/:reference` | `submission:read` | Private submission detail and permitted actions |
| GET | `/admin/team` | `team:manage` | Staff roles and account provisioning |
| GET | `/admin/removals` | `status:update` | Removal request queue |
| GET | `/admin/audit` | `audit:read` | Audit history |
| GET | `/admin/messages` | `status:update` | Contact inbox |
| GET | `/admin/email` | `audit:read` | Email outbox status and provider configuration |
| POST | `/api/admin/submissions/:reference/note` | `note:create` | Add private note |
| POST | `/api/admin/submissions/:reference/status` | `status:update` | Change editorial state |
| POST | `/api/admin/submissions/:reference/assign` | `submission:assign` | Assign reviewer |
| POST | `/api/admin/submissions/:reference/matching-tags` | `submission:tag` | Save controlled essay themes, background category and optional intended major |
| POST | `/api/admin/submissions/:reference/guardian-verify` | `guardian:verify` | Record additional permission check |
| POST | `/api/admin/submissions/:reference/publish` | `essay:publish` | Publish an approved essay |
| POST | `/api/admin/submissions/:reference/unpublish` | `essay:unpublish` | Remove from public view |
| POST | `/api/admin/team` | `team:manage` | Create an authorized TES role |
| POST | `/api/admin/team/:id` | `team:manage` | Change role/active state |
| POST | `/api/admin/removals/:id` | `status:update` | Process removal request |
| POST | `/api/admin/logout` | authenticated | End Access session through Access logout |

All admin POSTs require exact Origin and double-submit CSRF validation. A valid Access identity without an active TES team row is denied. Reviewers cannot see private contributor email or records assigned to someone else.

## HTTP behavior

`HEAD` mirrors `GET` status and headers without a response body. Unsupported methods receive an appropriate error. The Worker attaches security headers to public, admin and error responses.


## Public contact messages and contributor submissions

- Contact form messages are encrypted and stored in the private `contact_messages` D1 table. Staff with the `team:manage` capability can read them at `/admin/messages`.
- The contact route does not send an email notification or automatic reply. Staff use the reply-to address shown in the admin inbox and respond through their usual email client.
- Essay submissions are stored separately in the private editorial queue. Confirmation and other transactional emails are tracked in `email_outbox`; delivery depends on the configured email provider.


## Anonymous essay matching

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/match` | Matching interface; remains unavailable until at least 40 essays are published and AI/Vectorize/Turnstile resources are ready. |
| POST | `/api/match` | Accept a short reader description and return up to five related published essays. |

The endpoint is same-origin, guarded by the native Workers IP rate-limit binding (six requests per 60-second window per Cloudflare location) and a D1 keyed-hash backstop, and limited to 1,000 characters. Turnstile is verified server-side with the `tes_match` action before any embedding call. Submission uses a separate native limiter (three requests per 60-second window per Cloudflare location) plus a D1 backstop. The description is sent to Cloudflare Workers AI for one query embedding and used for one Vectorize query, then discarded. TES does not write it to D1, logs, audit events, analytics or Vectorize metadata, and does not cache it in browser storage. Each returned vector ID is revalidated against D1; only essays that remain published and successfully embedded are returned. Similarity scores are not exposed.
