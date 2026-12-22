import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const isoNow = () => new Date().toISOString();

export function openDatabase(databasePath = process.env.DATABASE_PATH || './var/tes.sqlite') {
  const absolute = resolve(databasePath);
  mkdirSync(dirname(absolute), { recursive: true });
  const db = new DatabaseSync(absolute);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  let version = db.prepare('PRAGMA user_version').get().user_version;
  const migrationsDir = new URL('../database/migrations/', import.meta.url);
  const migrations = readdirSync(migrationsDir).filter(name => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name)).sort();
  for (const name of migrations) {
    const migrationVersion = Number(name.slice(0,4));
    if (migrationVersion > version) {
      db.exec(readFileSync(new URL(name, migrationsDir), 'utf8'));
      version = db.prepare('PRAGMA user_version').get().user_version;
    }
  }
  return db;
}

export function createStaffUser(db, { email, displayName, passwordSalt, passwordHash, role = 'reviewer' }) {
  const now = isoNow();
  const id = randomUUID();
  db.prepare(`INSERT INTO staff_users (id,email,display_name,password_salt,password_hash,role,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(id, email.trim().toLowerCase(), displayName.trim(), passwordSalt, passwordHash, role, now, now);
  return db.prepare('SELECT id,email,display_name,role,is_active,created_at FROM staff_users WHERE id=?').get(id);
}

export function listPublishedEssays(db, { q = '', category = '', university = '', country = '', year = '', page = 1, pageSize = 9, sort = 'recent' } = {}) {
  const normalizedQuery = String(q).trim().slice(0, 100);
  const pattern = normalizedQuery ? `%${escapeLike(normalizedQuery)}%` : null;
  const categoryValue = category ? String(category).slice(0, 80) : null;
  const universityValue = university ? String(university).slice(0, 140) : null;
  const countryValue = country ? String(country).slice(0, 90) : null;
  const yearValue = /^\d{4}$/.test(String(year)) ? Number(year) : null;
  const values = [pattern, pattern, pattern, pattern, categoryValue, categoryValue, universityValue, universityValue, countryValue, countryValue, yearValue, yearValue];
  const total = db.prepare("SELECT COUNT(*) AS count FROM published_essays WHERE visibility='published' AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?)").get(...values).count;
  const safePageSize = Math.min(30, Math.max(1, Number(pageSize) || 9));
  const pages = Math.max(1, Math.ceil(total / safePageSize));
  const currentPage = Math.min(pages, Math.max(1, Number(page) || 1));
  const recentSql = "SELECT id,slug,title,category,university,country,application_year,attribution,contributor_note,substr(essay_text,1,320) AS excerpt,published_at FROM published_essays WHERE visibility='published' AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?) ORDER BY published_at DESC, title COLLATE NOCASE, slug ASC LIMIT ? OFFSET ?";
  const oldestSql = "SELECT id,slug,title,category,university,country,application_year,attribution,contributor_note,substr(essay_text,1,320) AS excerpt,published_at FROM published_essays WHERE visibility='published' AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?) ORDER BY published_at ASC, title COLLATE NOCASE, slug ASC LIMIT ? OFFSET ?";
  const titleSql = "SELECT id,slug,title,category,university,country,application_year,attribution,contributor_note,substr(essay_text,1,320) AS excerpt,published_at FROM published_essays WHERE visibility='published' AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR essay_text LIKE ? ESCAPE '\\' OR university LIKE ? ESCAPE '\\') AND (? IS NULL OR category=?) AND (? IS NULL OR university=?) AND (? IS NULL OR country=?) AND (? IS NULL OR application_year=?) ORDER BY title COLLATE NOCASE ASC, published_at DESC, slug ASC LIMIT ? OFFSET ?";
  const selectSql = sort === 'oldest' ? oldestSql : sort === 'title' ? titleSql : recentSql;
  const rows = db.prepare(selectSql).all(...values, safePageSize, (currentPage - 1) * safePageSize);
  return { rows, total, page: currentPage, pages, pageSize: safePageSize };
}

export function getPublishedEssay(db, slug) {
  return db.prepare(`SELECT id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,published_at
    FROM published_essays WHERE slug=? AND visibility='published'`).get(slug);
}

export function getFilterOptions(db) {
  return {
    categories: db.prepare("SELECT DISTINCT category AS value FROM published_essays WHERE visibility='published' ORDER BY category").all().map(x => x.value),
    universities: db.prepare("SELECT DISTINCT university AS value FROM published_essays WHERE visibility='published' AND university IS NOT NULL AND university<>'' ORDER BY university").all().map(x => x.value),
    countries: db.prepare("SELECT DISTINCT country AS value FROM published_essays WHERE visibility='published' AND country IS NOT NULL AND country<>'' ORDER BY country").all().map(x => x.value),
    years: db.prepare("SELECT DISTINCT application_year AS value FROM published_essays WHERE visibility='published' AND application_year IS NOT NULL ORDER BY application_year DESC").all().map(x => x.value)
  };
}

export function escapeLike(value) { return String(value).replace(/[\\%_]/g, ch => `\\${ch}`); }
export { isoNow };
