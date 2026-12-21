-- Cloudflare D1 production schema. D1 manages foreign-key enforcement and
-- transactions; do not add PRAGMA foreign_keys, BEGIN, COMMIT or user_version.
CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('administrator','editor','reviewer')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  access_subject TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','initial_screening','under_review','needs_information','approved','declined','scheduled','published','withdrawn','removal_requested')),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  essay_text TEXT NOT NULL,
  university TEXT,
  country TEXT,
  application_year INTEGER CHECK (application_year IS NULL OR application_year BETWEEN 2000 AND 2100),
  application_prompt TEXT,
  contributor_note TEXT,
  attribution_type TEXT NOT NULL CHECK (attribution_type IN ('full_name','first_name','preferred_name','anonymous')),
  attribution_name TEXT,
  contact_email_enc TEXT NOT NULL,
  contact_email_hash TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  consent_text TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  guardian_consent_status TEXT NOT NULL DEFAULT 'not_required' CHECK (guardian_consent_status IN ('not_required','pending','verified','rejected')),
  idempotency_key TEXT NOT NULL UNIQUE,
  assigned_to TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  assigned_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_submissions_status_created ON submissions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_email_hash ON submissions(contact_email_hash);
CREATE INDEX IF NOT EXISTS idx_submissions_assigned ON submissions(assigned_to,status,created_at DESC);

CREATE TABLE IF NOT EXISTS published_essays (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  essay_text TEXT NOT NULL,
  university TEXT,
  country TEXT,
  application_year INTEGER,
  attribution TEXT NOT NULL,
  contributor_note TEXT,
  visibility TEXT NOT NULL DEFAULT 'unpublished' CHECK (visibility IN ('published','unpublished')),
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_public_essays_visibility_date ON published_essays(visibility,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_public_essays_category ON published_essays(category,visibility);
CREATE INDEX IF NOT EXISTS idx_public_essays_country ON published_essays(country,visibility);
CREATE INDEX IF NOT EXISTS idx_public_essays_year ON published_essays(application_year,visibility);

CREATE TABLE IF NOT EXISTS review_notes (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_review_notes_submission ON review_notes(submission_id,created_at DESC);

CREATE TABLE IF NOT EXISTS review_events (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id),
  from_status TEXT,
  to_status TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_review_events_submission ON review_events(submission_id,created_at DESC);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  staff_user_id TEXT REFERENCES staff_users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at DESC);

CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY,
  submission_id TEXT REFERENCES submissions(id) ON DELETE SET NULL,
  recipient_enc TEXT NOT NULL,
  template_key TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','simulated')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  locked_until TEXT,
  last_error_code TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_outbox_pending ON email_outbox(status,next_attempt_at,created_at);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  sender_email_enc TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON contact_messages(created_at DESC);

CREATE TABLE IF NOT EXISTS removal_requests (
  id TEXT PRIMARY KEY,
  submission_id TEXT REFERENCES submissions(id) ON DELETE SET NULL,
  essay_id TEXT REFERENCES published_essays(id) ON DELETE SET NULL,
  requester_email_enc TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','reviewing','completed','declined')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_removals_status_created ON removal_requests(status,created_at DESC);

CREATE TABLE IF NOT EXISTS idempotency_records (
  key TEXT PRIMARY KEY,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limit_events (
  id TEXT PRIMARY KEY,
  subject_hash TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_subject_action_date ON rate_limit_events(subject_hash,action,created_at);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Prevent accidental loss of the last active administrator even if a future
-- code path forgets the application-level check.
CREATE TRIGGER IF NOT EXISTS prevent_last_admin_deactivation
BEFORE UPDATE OF role,is_active ON staff_users
WHEN OLD.role='administrator' AND OLD.is_active=1
 AND (NEW.role<>'administrator' OR NEW.is_active=0)
 AND (SELECT COUNT(*) FROM staff_users WHERE role='administrator' AND is_active=1)=1
BEGIN
  SELECT RAISE(ABORT,'At least one active administrator must remain.');
END;
CREATE INDEX IF NOT EXISTS idx_public_essays_university ON published_essays(university,visibility);
