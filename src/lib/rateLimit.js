export function createRateLimiter({
  limit = 10,
  windowMs = 15 * 60 * 1000,
  now = Date.now,
} = {}) {
  if (
    !Number.isSafeInteger(limit)
    || limit < 1
    || !Number.isSafeInteger(windowMs)
    || windowMs < 1
    || typeof now !== 'function'
  ) {
    throw new TypeError('A positive rate limit, window and clock are required.');
  }

  const windows = new Map();
  let lastCleanup = 0;
  return function consumeRateLimit(key) {
    if (typeof key !== 'string' || key === '') {
      throw new TypeError('A rate-limit key is required.');
    }
    const timestamp = now();
    if (!Number.isFinite(timestamp)) {
      throw new TypeError('The rate-limit clock must return a timestamp.');
    }
    if (timestamp - lastCleanup >= windowMs) {
      for (const [storedKey, window] of windows) {
        if (window.resetAt <= timestamp) {
          windows.delete(storedKey);
        }
      }
      lastCleanup = timestamp;
    }

    let current = windows.get(key);
    if (!current || timestamp >= current.resetAt) {
      current = { count: 0, resetAt: timestamp + windowMs };
    }
    if (current.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - timestamp) / 1000)),
      };
    }
    current.count += 1;
    windows.set(key, current);
    return {
      allowed: true,
      remaining: limit - current.count,
    };
  };
}
