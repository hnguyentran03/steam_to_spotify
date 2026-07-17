import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let db: DatabaseSync | null = null;
let dbPath = process.env.OST_CACHE_PATH ?? path.join(process.cwd(), '.data', 'cache.sqlite');
let warned = false;

function getDb(): DatabaseSync {
  if (!db) {
    if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL');
    db.exec(
      'CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL)'
    );
  }
  return db;
}

// The cache must never take a feature down: any sqlite failure logs once and
// behaves as a miss / no-op.
function warnOnce(err: unknown): void {
  if (!warned) {
    warned = true;
    console.warn('OST cache unavailable; continuing without it:', err);
  }
}

export function cacheGet<T>(key: string): T | null {
  try {
    const row = getDb()
      .prepare('SELECT value, expires_at FROM cache WHERE key = ?')
      .get(key) as { value: string; expires_at: number } | undefined;
    if (!row) return null;
    if (row.expires_at <= Date.now()) {
      getDb().prepare('DELETE FROM cache WHERE key = ?').run(key);
      return null;
    }
    return JSON.parse(row.value) as T;
  } catch (err) {
    warnOnce(err);
    return null;
  }
}

export function cacheSet(key: string, value: unknown, ttlMs: number): void {
  try {
    const d = getDb();
    d.prepare('DELETE FROM cache WHERE expires_at <= ?').run(Date.now());
    d.prepare(
      `INSERT INTO cache (key, value, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`
    ).run(key, JSON.stringify(value), Date.now() + ttlMs);
  } catch (err) {
    warnOnce(err);
  }
}

// Closes the current database and re-targets the cache so each test starts
// cold, e.g. resetCache(':memory:').
export function resetCache(newPath?: string): void {
  try {
    db?.close();
  } catch {
    // already closed or never opened
  }
  db = null;
  warned = false;
  if (newPath) dbPath = newPath;
}
