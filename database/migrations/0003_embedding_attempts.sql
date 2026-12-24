ALTER TABLE published_essays ADD COLUMN embedding_attempts INTEGER NOT NULL DEFAULT 0 CHECK (embedding_attempts >= 0);
ALTER TABLE published_essays ADD COLUMN embedding_claim_token TEXT;
ALTER TABLE published_essays ADD COLUMN embedding_claimed_until TEXT;

PRAGMA user_version = 3;
