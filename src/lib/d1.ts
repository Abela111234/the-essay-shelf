export interface PublishedEssay {
  id: string;
  slug: string;
  title: string;
  category: string;
  essay_text: string;
  university: string | null;
  country: string | null;
  application_year: number | null;
  attribution: string;
  contributor_note: string | null;
  excerpt?: string;
  published_at: string;
}

export interface EssayFilters {
  q?: string;
  category?: string;
  university?: string;
  country?: string;
  year?: string;
  page?: number;
  pageSize?: number;
  sort?: 'recent' | 'oldest' | 'title';
}

export interface EssayPageResult {
  rows: PublishedEssay[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
}

export interface FilterOptions {
  categories: string[];
  universities: string[];
  countries: string[];
  years: number[];
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export async function getFilterOptions(db: D1Database): Promise<FilterOptions> {
  const [categories, universities, countries, years] = await Promise.all([
    db.prepare("SELECT DISTINCT category AS value FROM published_essays WHERE visibility=? ORDER BY category").bind('published').all<{ value: string }>(),
    db.prepare("SELECT DISTINCT university AS value FROM published_essays WHERE visibility=? AND university IS NOT NULL AND university<>'' ORDER BY university").bind('published').all<{ value: string }>(),
    db.prepare("SELECT DISTINCT country AS value FROM published_essays WHERE visibility=? AND country IS NOT NULL AND country<>'' ORDER BY country").bind('published').all<{ value: string }>(),
    db.prepare("SELECT DISTINCT application_year AS value FROM published_essays WHERE visibility=? AND application_year IS NOT NULL ORDER BY application_year DESC").bind('published').all<{ value: number }>(),
  ]);

  return {
    categories: categories.results.map((row) => row.value),
    universities: universities.results.map((row) => row.value),
    countries: countries.results.map((row) => row.value),
    years: years.results.map((row) => row.value),
  };
}

export async function listPublishedEssays(db: D1Database, filters: EssayFilters = {}): Promise<EssayPageResult> {
  const normalizedQuery = filters.q?.trim().slice(0, 100) ?? '';
  const pattern = normalizedQuery ? `%${escapeLike(normalizedQuery)}%` : null;
  const category = filters.category ? filters.category.slice(0, 80) : null;
  const university = filters.university ? filters.university.slice(0, 140) : null;
  const country = filters.country ? filters.country.slice(0, 90) : null;
  const year = filters.year && /^\d{4}$/.test(filters.year) ? Number(filters.year) : null;

  // Fixed SQL: request values are never concatenated into SQL text.
  const values = ['published', pattern, pattern, pattern, pattern, category, category, university, university, country, country, year, year];
  const count = await db.prepare("SELECT COUNT(*) AS count FROM published_essays WHERE visibility=? AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?)")
    .bind(...values)
    .first<{ count: number }>();
  const pageSize = Math.min(30, Math.max(1, Number(filters.pageSize) || 9));
  const total = Number(count?.count ?? 0);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(filters.page) || 1));
  const selectSql = filters.sort === 'oldest'
    ? "SELECT id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,substr(essay_text,1,320) AS excerpt,published_at FROM published_essays WHERE visibility=? AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?) ORDER BY published_at ASC,title COLLATE NOCASE,slug ASC LIMIT ? OFFSET ?"
    : filters.sort === 'title'
      ? "SELECT id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,substr(essay_text,1,320) AS excerpt,published_at FROM published_essays WHERE visibility=? AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?) ORDER BY title COLLATE NOCASE ASC,published_at DESC,slug ASC LIMIT ? OFFSET ?"
      : "SELECT id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,substr(essay_text,1,320) AS excerpt,published_at FROM published_essays WHERE visibility=? AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?) ORDER BY published_at DESC,title COLLATE NOCASE,slug ASC LIMIT ? OFFSET ?";
  const rows = await db.prepare(selectSql)
    .bind(...values, pageSize, (page - 1) * pageSize).all<PublishedEssay>();

  return { rows: rows.results, total, page, pages, pageSize };
}

export async function getPublishedEssay(db: D1Database, slug: string): Promise<PublishedEssay | null> {
  return db.prepare(`
    SELECT id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,published_at
    FROM published_essays WHERE slug=? AND visibility=? LIMIT 1
  `).bind(slug.slice(0, 180), 'published').first<PublishedEssay>();
}

export async function getRelatedEssays(db: D1Database, essay: PublishedEssay, limit = 3): Promise<PublishedEssay[]> {
  const result = await db.prepare(`
    SELECT id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,
      substr(essay_text,1,320) AS excerpt,published_at
    FROM published_essays WHERE visibility=? AND category=? AND id<>?
    ORDER BY published_at DESC LIMIT ?
  `).bind('published', essay.category, essay.id, Math.min(6, Math.max(1, limit))).all<PublishedEssay>();
  return result.results;
}

export function readingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}
