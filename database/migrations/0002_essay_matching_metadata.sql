-- Editor-selected matching metadata and embedding state for TES public essays.
-- No visitor-submitted description or query is stored by this migration.
-- Tags also live on private submissions so they can be required before publication.
ALTER TABLE submissions ADD COLUMN theme_tags TEXT;
ALTER TABLE submissions ADD COLUMN background_category TEXT;
ALTER TABLE submissions ADD COLUMN intended_major TEXT;

ALTER TABLE published_essays ADD COLUMN theme_tags TEXT;
ALTER TABLE published_essays ADD COLUMN background_category TEXT;
ALTER TABLE published_essays ADD COLUMN intended_major TEXT;
ALTER TABLE published_essays ADD COLUMN embedding_status TEXT DEFAULT 'pending'
  CHECK (embedding_status IS NULL OR embedding_status IN ('pending','embedded','failed'));
ALTER TABLE published_essays ADD COLUMN embedded_at TEXT;

-- Preserve the requested NULL state for essays that existed before this feature.
-- New public projections created after this migration receive the 'pending' default.
UPDATE published_essays SET embedding_status = NULL;

PRAGMA user_version = 2;
