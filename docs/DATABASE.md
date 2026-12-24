# Database design

## Production D1

The production schema lives in `database/cloudflare/migrations/0001_initial.sql`. It uses D1/SQLite types, foreign keys, unique constraints, check constraints and indexes. D1 manages its own transactions/migration state; the migration intentionally contains no manual `BEGIN`, `COMMIT`, `PRAGMA foreign_keys` or `user_version` commands.

Core tables:

- `staff_users`: Access identity email, stable subject, display name, role and active state.
- `submissions`: private unpublished submission; essay and contributor fields are encrypted; email is encrypted and has an HMAC lookup hash; includes consent version/time, guardian permission state, idempotency key and optional reviewer assignment.
- `published_essays`: public copy with an independent visibility flag, unique slug and public text. Public queries always require `visibility='published'`. Migration `0002_essay_matching_metadata.sql` adds editor-managed `theme_tags` (JSON array string), `background_category`, and normalized `intended_major`, plus `embedding_status` and `embedded_at` for future vector indexing.
- `submissions`: the same three editor-managed tag fields are stored on the private review record so tags can be required before approval and copied into the public projection at publication. These fields are never populated from a reader's matching-form text.
- Existing public essays retain `NULL` for all new metadata, including `embedding_status`; new public projections default to `pending` until their embedding job finishes.
- `review_notes`, `review_events`, `audit_events`: private editorial timeline and audit history.
- `email_outbox`: encrypted recipient and payload, status, attempt count, retry date and lock lease.
- `contact_messages`, `removal_requests`: encrypted private contact details and message bodies.
- `idempotency_records`, `rate_limit_events`, `site_settings`: operational safeguards and small settings.

The migration includes indexes for status/created date, assignment queue, public visibility/date, category/country/year, pending mail, review history, removal queue and hashed rate-limit subjects. A D1 trigger prevents deactivation/demotion of the final active administrator.

## Local SQLite reference schema

Local migrations are in `database/migrations/`. They serve the Node prototype and are not copied to production D1. The local schema includes local file metadata and ClamAV status fields that are intentionally not part of the text-only Worker release.

## Privacy boundaries

The Worker never returns `submissions` directly as a public response. It decrypts private values only for authorized editorial routes. Publication explicitly creates/updates a `published_essays` row and does not expose the contributor's private email. Anonymous attribution is projected as `Anonymous`; first-name attribution stores only a first name.

## Encryption

Worker private values use AES-256-GCM. An envelope includes the key identifier, IV, authentication tag and ciphertext. `DATA_ENCRYPTION_KEY` is the active base64-encoded 32-byte key. `DATA_ENCRYPTION_KEY_PREVIOUS` may contain comma-separated previous keys while rotating. `EMAIL_HASH_KEY` is an independent secret for HMAC pseudonymous lookup. Never reuse the encryption key as the HMAC key.

To rotate: generate a new active key; move the prior active key into the previous-key list; deploy and verify old and new records decrypt; re-encrypt existing rows in a controlled migration; verify counts and samples; only then remove the old key. The automated tests prove old envelopes remain decryptable with a previous key, not a production data migration.

## Local test harness

`tests/worker.test.mjs` executes the D1 migration with Node's `node:sqlite` and exposes a small D1-like prepared statement/batch API. It validates SQL shape and transactional workflows against SQLite. It is not a substitute for the real D1 engine or remote migration verification.
