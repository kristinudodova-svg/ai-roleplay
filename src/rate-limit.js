export class RateLimit {
  constructor({ windowMs = 60_000, limit = 12 } = {}) {
    this.windowMs = windowMs;
    this.limit = limit;
    this.requests = new Map();
  }

  check(key) {
    const now = Date.now();
    const entries = (this.requests.get(key) || []).filter(time => now - time < this.windowMs);
    if (entries.length >= this.limit) return false;
    entries.push(now);
    this.requests.set(key, entries);
    return true;
  }
}
