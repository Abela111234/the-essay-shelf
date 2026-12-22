import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDatabase, listPublishedEssays } from '../src/db.mjs';

test('published essay sorting is stable and keeps pagination deterministic', () => {
  const root = mkdtempSync(join(tmpdir(), 'tes-sort-'));
  mkdirSync(root, { recursive: true });
  const db = openDatabase(join(root, 'tes.sqlite'));
  try {
    const samples = [
      { slug: 'sort-charlie', title: 'Charlie', publishedAt: '2025-01-03T00:00:00.000Z' },
      { slug: 'sort-alpha', title: 'Alpha', publishedAt: '2025-01-01T00:00:00.000Z' },
      { slug: 'sort-bravo', title: 'Bravo', publishedAt: '2025-01-02T00:00:00.000Z' },
    ];
    for (const sample of samples) {
      const submissionId = randomUUID();
      const now = sample.publishedAt;
      db.prepare(`INSERT INTO submissions (id,reference_code,status,title,category,essay_text,attribution_type,attribution_name,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,idempotency_key,created_at,updated_at)
        VALUES (?,?,'published',?,'Personal statement',?,'anonymous',NULL,'enc','hash','v1','sample',?,?,?,?)`)
        .run(submissionId, `SORT-${sample.slug}`, sample.title, `${sample.title} sample essay text`, now, `sort-${sample.slug}`, now, now);
      db.prepare(`INSERT INTO published_essays (id,submission_id,slug,title,category,essay_text,attribution,visibility,published_at,created_at,updated_at)
        VALUES (?,?,?,?,?,?,'Anonymous','published',?,?,?)`)
        .run(randomUUID(), submissionId, sample.slug, sample.title, 'Personal statement', `${sample.title} sample essay text`, sample.publishedAt, now, now);
    }
    const recent = listPublishedEssays(db, { sort: 'recent', pageSize: 10 });
    assert.deepEqual(recent.rows.map(row => row.title), ['Charlie', 'Bravo', 'Alpha']);
    const oldest = listPublishedEssays(db, { sort: 'oldest', pageSize: 10 });
    assert.deepEqual(oldest.rows.map(row => row.title), ['Alpha', 'Bravo', 'Charlie']);
    const firstPage = listPublishedEssays(db, { sort: 'title', pageSize: 2, page: 1 });
    const secondPage = listPublishedEssays(db, { sort: 'title', pageSize: 2, page: 2 });
    assert.deepEqual(firstPage.rows.map(row => row.title), ['Alpha', 'Bravo']);
    assert.deepEqual(secondPage.rows.map(row => row.title), ['Charlie']);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
