// Small in-memory, per-IP rate limiter (no dependency).
// Fine for a single Render instance; counts reset when the process restarts.
// Requires app.set('trust proxy', 1) behind Render so req.ip is the client IP.
export function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map(); // ip -> array of timestamps

  const sweep = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [ip, times] of hits) {
      const recent = times.filter((t) => t > cutoff);
      if (recent.length) hits.set(ip, recent);
      else hits.delete(ip);
    }
  }, windowMs);
  sweep.unref();

  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || 'unknown';
    const recent = (hits.get(ip) || []).filter((t) => t > now - windowMs);
    if (recent.length >= max) {
      res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      const text = message || 'Too many requests. Please try again later.';
      return req.is('application/json') || req.accepts(['html', 'json']) === 'json'
        ? res.status(429).json({ error: text })
        : res.status(429).type('text').send(text);
    }
    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}
