import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheGet, cacheSet, resetCache } from '@/lib/cache';

beforeEach(() => {
  resetCache(':memory:');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('cache', () => {
  it('returns null on a miss', () => {
    expect(cacheGet('nope')).toBeNull();
  });

  it('round-trips JSON values', () => {
    cacheSet('k', { a: [1, 2], b: 'x' }, 60_000);
    expect(cacheGet('k')).toEqual({ a: [1, 2], b: 'x' });
  });

  it('overwrites an existing key', () => {
    cacheSet('k', 'old', 60_000);
    cacheSet('k', 'new', 60_000);
    expect(cacheGet('k')).toBe('new');
  });

  it('expires entries after their TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    cacheSet('k', 'v', 60_000);
    vi.setSystemTime(1_060_001);
    expect(cacheGet('k')).toBeNull();
  });

  it('keeps entries within their TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    cacheSet('k', 'v', 60_000);
    vi.setSystemTime(1_059_999);
    expect(cacheGet('k')).toBe('v');
  });

  it('purges expired rows on write', () => {
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'ost-cache-')), 'cache.sqlite');
    resetCache(file);
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    cacheSet('stale', 'v', 1_000);
    vi.setSystemTime(1_002_000);
    cacheSet('fresh', 'v', 60_000);
    resetCache(':memory:'); // close the writer before inspecting the file
    const rows = new DatabaseSync(file).prepare('SELECT key FROM cache').all();
    expect(rows).toEqual([{ key: 'fresh' }]);
  });

  it('degrades to a no-op when the database cannot be opened', () => {
    resetCache(os.tmpdir()); // a directory is not a valid database file
    expect(() => cacheSet('k', 'v', 60_000)).not.toThrow();
    expect(cacheGet('k')).toBeNull();
  });
});
