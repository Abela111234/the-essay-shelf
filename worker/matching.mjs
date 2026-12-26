import {
  MATCHING_MODEL_ID,
  MATCHING_VECTOR_DIMENSIONS,
  MATCHING_MAX_EMBEDDING_CHARS,
  MATCHING_MAX_EMBEDDING_ATTEMPTS,
  MATCHING_EMBEDDING_BATCH_SIZE,
  MATCHING_EMBEDDING_LEASE_MS,
  MATCHING_MIN_PUBLISHED_ESSAYS,
  MATCHING_MIN_SIMILARITY,
  MATCHING_MAX_QUERY_CHARS,
  MATCHING_RESULT_LIMIT,
} from '../src/matching-constants.mjs';
import { THEME_TAGS, BACKGROUND_CATEGORIES, normalizeBackgroundCategory, normalizeIntendedMajor, parseThemeTags } from '../src/matching-taxonomy.mjs';

const dbFirst = (db, sql, ...values) => db.prepare(sql).bind(...values).first();
const dbAll = async (db, sql, ...values) => (await db.prepare(sql).bind(...values).all()).results || [];
const dbRun = (db, sql, ...values) => db.prepare(sql).bind(...values).run();
const nowIso = () => new Date().toISOString();

function boundedText(value, limit) {
  return Array.from(String(value ?? '').replace(/\s+/g, ' ').trim()).slice(0, limit).join('').trim();
}
function optionLabel(options, value) {
  return options.find((option) => option.value === value)?.label || '';
}
function essayEmbeddingText(essay) {
  const themes = parseThemeTags(essay.theme_tags).map((value) => optionLabel(THEME_TAGS, value)).filter(Boolean);
  const background = optionLabel(BACKGROUND_CATEGORIES, normalizeBackgroundCategory(essay.background_category));
  const major = normalizeIntendedMajor(essay.intended_major);
  return boundedText([
    `Title: ${essay.title}`,
    `Category: ${essay.category}`,
    themes.length ? `Themes: ${themes.join(', ')}` : '',
    background && essay.background_category !== 'not_stated' ? `Educational context: ${background}` : '',
    major ? `Intended field: ${major}` : '',
    `Essay: ${essay.essay_text}`,
  ].filter(Boolean).join('. '), MATCHING_MAX_EMBEDDING_CHARS);
}
function vectorFromResult(result) {
  const vector = Array.isArray(result?.data?.[0]) ? result.data[0] : result?.data;
  if (!Array.isArray(vector) || vector.length !== MATCHING_VECTOR_DIMENSIONS
    || vector.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('The embedding model returned an invalid vector.');
  }
  return vector;
}
async function createEmbedding(env, text, limit = MATCHING_MAX_EMBEDDING_CHARS) {
  const result = await env.AI.run(MATCHING_MODEL_ID, { text: [boundedText(text, limit)], pooling: 'mean' });
  return vectorFromResult(result);
}

export async function countEmbeddedEssays(db) {
  const row = await dbFirst(db, `SELECT COUNT(*) AS count FROM published_essays
    WHERE visibility='published' AND embedding_status='embedded'`);
  return Number(row?.count || 0);
}
export async function countPublishedEssays(db) {
  const row = await dbFirst(db, "SELECT COUNT(*) AS count FROM published_essays WHERE visibility='published'");
  return Number(row?.count || 0);
}

export async function isMatchingFeatureEnabled(db) {
  return (await countPublishedEssays(db)) >= MATCHING_MIN_PUBLISHED_ESSAYS;
}

export async function deleteEssayVector(env, essayId) {
  if (!env?.ESSAY_VECTORS || !essayId) return false;
  try {
    await env.ESSAY_VECTORS.deleteByIds([String(essayId)]);
    return true;
  } catch {
    // D1 visibility/status checks prevent a stale vector from becoming a public result.
    return false;
  }
}

export async function processEmbeddingQueue(env, { limit = MATCHING_EMBEDDING_BATCH_SIZE } = {}) {
  if (!env?.AI || !env?.ESSAY_VECTORS) return { processed: 0, failed: 0, claimed: 0, skipped: true };
  const batchSize = Math.max(1, Math.min(MATCHING_EMBEDDING_BATCH_SIZE, Number(limit) || MATCHING_EMBEDDING_BATCH_SIZE));
  const now = nowIso();
  const rows = await dbAll(env.DB, `SELECT id,title,category,essay_text,theme_tags,background_category,intended_major,updated_at
    FROM published_essays
    WHERE visibility='published'
      AND (embedding_status IS NULL OR embedding_status='pending')
      AND embedding_attempts < ?
      AND (embedding_claim_token IS NULL OR embedding_claimed_until < ?)
    ORDER BY COALESCE(published_at,created_at),id LIMIT ?`,
  MATCHING_MAX_EMBEDDING_ATTEMPTS, now, batchSize);

  let processed = 0, failed = 0, claimedCount = 0;
  for (const essay of rows) {
    const claimToken = crypto.randomUUID();
    const claimedUntil = new Date(Date.now() + MATCHING_EMBEDDING_LEASE_MS).toISOString();
    const claim = await dbRun(env.DB, `UPDATE published_essays
      SET embedding_claim_token=?,embedding_claimed_until=?
      WHERE id=? AND visibility='published'
        AND (embedding_status IS NULL OR embedding_status='pending')
        AND embedding_attempts < ? AND updated_at=?
        AND (embedding_claim_token IS NULL OR embedding_claimed_until < ?)`,
    claimToken, claimedUntil, essay.id, MATCHING_MAX_EMBEDDING_ATTEMPTS, essay.updated_at, now);
    if (Number(claim.meta?.changes || 0) !== 1) continue;
    claimedCount += 1;

    try {
      const values = await createEmbedding(env, essayEmbeddingText(essay));
      const themes = parseThemeTags(essay.theme_tags);
      await env.ESSAY_VECTORS.upsert([{
        id: String(essay.id),
        values,
        metadata: {
          visibility: 'published',
          background_category: normalizeBackgroundCategory(essay.background_category) || 'other',
          primary_theme: themes[0] || 'other',
          theme_tags: JSON.stringify(themes),
        },
      }]);
      const saved = await dbRun(env.DB, `UPDATE published_essays
        SET embedding_status='embedded',embedded_at=?,embedding_attempts=0,
            embedding_claim_token=NULL,embedding_claimed_until=NULL,updated_at=?
        WHERE id=? AND visibility='published' AND embedding_claim_token=? AND updated_at=?`,
      nowIso(), nowIso(), essay.id, claimToken, essay.updated_at);
      if (Number(saved.meta?.changes || 0) === 1) processed += 1;
    } catch (error) {
      console.error('[TES] Essay embedding failed', String(essay.id), String(error?.message || 'unknown error').slice(0, 300));
      try {
        await dbRun(env.DB, `UPDATE published_essays
          SET embedding_attempts=embedding_attempts+1,
              embedding_status=CASE WHEN embedding_attempts+1 >= ? THEN 'failed' ELSE 'pending' END,
              embedding_claim_token=NULL,embedding_claimed_until=NULL,updated_at=?
          WHERE id=? AND visibility='published' AND embedding_claim_token=? AND updated_at=?`,
        MATCHING_MAX_EMBEDDING_ATTEMPTS, nowIso(), essay.id, claimToken, essay.updated_at);
      } catch {
        // A short claim lease expires even if D1 cannot record a transient failure.
      }
      failed += 1;
    }
  }
  return { processed, failed, claimed: claimedCount, skipped: false };
}

export async function matchPublicEssays(env, description) {
  if (!env?.AI || !env?.ESSAY_VECTORS) {
    throw Object.assign(new Error('Essay matching is temporarily unavailable.'), { status: 503 });
  }
  if (!await isMatchingFeatureEnabled(env.DB)) {
    throw Object.assign(new Error('Personalized matching will open once 40 essays have been published.'), { status: 503 });
  }

  // Reader input is transient: it is embedded and queried once, then discarded.
  const vector = await createEmbedding(env, \`Reader perspective and interests: \${description}\`, MATCHING_MAX_QUERY_CHARS);
  const response = await env.ESSAY_VECTORS.query(vector, { topK: MATCHING_RESULT_LIMIT, returnMetadata: 'none' });
  const ranked = (response?.matches || [])
    .filter((match) => typeof match?.score === 'number' && match.score >= MATCHING_MIN_SIMILARITY)
    .map((match) => ({ id: String(match.id || ''), score: match.score }))
    .filter((match) => match.id)
    .slice(0, MATCHING_RESULT_LIMIT);
  const ids = [...new Set(ranked.map((match) => match.id))];
  if (!ids.length) return [];

  const placeholders = Array.from({ length: MATCHING_RESULT_LIMIT }, () => '?').join(',');
  const rows = await dbAll(env.DB, \`SELECT id,slug,title,category,attribution,theme_tags,substr(essay_text,1,360) AS excerpt
    FROM published_essays WHERE id IN (\${placeholders}) AND visibility='published' AND embedding_status='embedded'\`,
  ...Array.from({ length: MATCHING_RESULT_LIMIT }, (_, index) => ids[index] || ''));
  const byId = new Map(rows.map((essay) => [String(essay.id), essay]));
  return ranked.flatMap((match) => {
    const essay = byId.get(match.id);
    if (!essay) return [];
    return [{
      id: essay.id,
      slug: essay.slug,
      title: essay.title,
      category: essay.category,
      attribution: essay.attribution,
      excerpt: essay.excerpt,
      matchedThemes: parseThemeTags(essay.theme_tags).map((tag) => optionLabel(THEME_TAGS, tag)).filter(Boolean),
    }];
  });
}
