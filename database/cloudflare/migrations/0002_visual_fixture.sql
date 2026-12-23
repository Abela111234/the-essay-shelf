-- Temporary local-only fixture for the cinematic photography browser check.
-- This migration is removed from the branch after screenshots are captured.
INSERT OR IGNORE INTO submissions (
  id, reference_code, status, title, category, essay_text,
  attribution_type, contact_email_enc, contact_email_hash,
  consent_version, consent_text, consent_at, idempotency_key,
  created_at, updated_at
) VALUES (
  'visual-submission', 'VISUAL-TEST', 'published',
  'A Small Experiment in Patience', 'Academic interest',
  'The first graph looked convincing. It had a clean curve, a clear label, and exactly the result I expected to find. I printed it and pinned it above my desk.

A week later, I noticed that I had measured the wrong quantity. I started again, checked the units, and kept the results that did not fit my prediction.',
  'anonymous', 'fixture', 'fixture', 'visual-test',
  'Fictional browser fixture only; not real contributor content.',
  '2026-12-23T00:00:00.000Z', 'visual-test',
  '2026-12-23T00:00:00.000Z', '2026-12-23T00:00:00.000Z'
);

INSERT OR IGNORE INTO published_essays (
  id, submission_id, slug, title, category, essay_text,
  university, country, application_year, attribution, visibility,
  published_at, created_at, updated_at
) VALUES (
  'visual-essay', 'visual-submission', 'visual-test-essay',
  'A Small Experiment in Patience', 'Academic interest',
  'The first graph looked convincing. It had a clean curve, a clear label, and exactly the result I expected to find. I printed it and pinned it above my desk.

A week later, I noticed that I had measured the wrong quantity. I started again, checked the units, and kept the results that did not fit my prediction.',
  'Example University', 'Ethiopia', 2026, 'Anonymous', 'published',
  '2026-12-23T00:00:00.000Z', '2026-12-23T00:00:00.000Z',
  '2026-12-23T00:00:00.000Z'
);
