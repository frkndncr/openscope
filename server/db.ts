import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Everything on disk can be fetched again, so the file is safe to delete. */
export function openDb(path?: string): DatabaseSync {
  if (!path) {
    const dir = resolve(process.env.DATA_DIR ?? resolve(import.meta.dirname, '../data'));
    mkdirSync(dir, { recursive: true });
    path = resolve(dir, 'openscope.db');
  }
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL, summary TEXT NOT NULL, url TEXT NOT NULL,
      outlet TEXT NOT NULL, kind TEXT NOT NULL, lang TEXT NOT NULL,
      category TEXT NOT NULL, countries TEXT NOT NULL,
      published INTEGER NOT NULL, outlets INTEGER NOT NULL DEFAULT 1,
      lat REAL, lng REAL, place TEXT, folded TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS stories_published ON stories (published DESC);
    CREATE TABLE IF NOT EXISTS story_countries (
      country TEXT NOT NULL, story INTEGER NOT NULL REFERENCES stories (id) ON DELETE CASCADE,
      PRIMARY KEY (country, story)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS story_countries_story ON story_countries (story);
    CREATE TABLE IF NOT EXISTS reports (
      url TEXT PRIMARY KEY, story INTEGER NOT NULL REFERENCES stories (id) ON DELETE CASCADE,
      outlet TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, published INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS reports_story ON reports (story);
    CREATE TABLE IF NOT EXISTS batches (name TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS catalogs (network TEXT PRIMARY KEY, at INTEGER NOT NULL, cameras TEXT NOT NULL) WITHOUT ROWID;
    PRAGMA foreign_keys = ON;
  `);
  return db;
}
