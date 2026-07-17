// Fixed-window, in-memory, per-process limiter. On a serverless deploy each
// instance counts separately, so this is best-effort abuse blunting rather
// than a hard guarantee — a shared store (Redis, Upstash) would be needed for
// that, which this hobby deployment doesn't warrant.
const windows = new Map<string, { count: number; resetAt: number }>();

const MAX_KEYS = 10_000;

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (windows.size > MAX_KEYS) {
    for (const [k, w] of windows) {
      if (now >= w.resetAt) windows.delete(k);
    }
  }
  const w = windows.get(key);
  if (!w || now >= w.resetAt) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  w.count += 1;
  return w.count <= limit;
}

export function clearRateLimits(): void {
  windows.clear();
}
