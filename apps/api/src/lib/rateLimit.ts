import type { Context, Next } from 'hono';

/**
 * Fixed-window limiter in process memory.
 * shortcut: per instance only, so N replicas allow N× the limit; move to Redis/Postgres when the API scales out.
 */
export function rateLimit({ limit, windowMs, key }: { limit: number; windowMs: number; key: (c: Context) => string }) {
  const hits = new Map<string, { count: number; reset: number }>();
  return async (c: Context, next: Next) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    const k = key(c);
    const entry = hits.get(k);
    const cur = entry && entry.reset > now ? entry : { count: 0, reset: now + windowMs };
    cur.count += 1;
    hits.set(k, cur);
    if (cur.count > limit) {
      c.header('Retry-After', String(Math.ceil((cur.reset - now) / 1000)));
      return c.json({ error: 'Too many requests' }, 429);
    }
    await next();
  };
}

/** Client address behind the reverse proxy (first X-Forwarded-For hop), else a shared bucket. */
export const clientIp = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0].trim() || c.req.header('x-real-ip') || 'unknown';
