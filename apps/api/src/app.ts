import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { createHash, timingSafeEqual } from 'node:crypto';
import { allowedOrigins, type Env } from './env.js';
import { runRepriceJob, type RepriceStore } from './jobs/reprice.js';
import { createSupabaseStore } from './jobs/supabase-store.js';

export interface AppDeps {
  /** Overrides the Supabase-backed job store (tests). */
  repriceStore?: RepriceStore;
}

/** Constant-time comparison of a bearer token with the configured secret. */
export function bearerMatches(header: string | undefined, secret: string): boolean {
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  const a = createHash('sha256').update(token).digest();
  const b = createHash('sha256').update(secret).digest();
  return token.length > 0 && timingSafeEqual(a, b);
}

/**
 * HTTP API: the health check and job endpoints. Job endpoints are plain HTTP
 * so any scheduler can call them (pg_cron, GitHub Actions, system cron); each
 * requires `Authorization: Bearer <CRON_SECRET>`.
 */
export function createApp(env: Env, deps: AppDeps = {}): Hono {
  const app = new Hono();
  const origins = allowedOrigins(env);

  app.use('*', secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    strictTransportSecurity: 'max-age=63072000; includeSubDomains; preload',
    xFrameOptions: 'DENY',
    referrerPolicy: 'strict-origin-when-cross-origin',
    permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
  }));
  // CORS fails closed: unknown origins get no CORS headers.
  app.use('*', cors({ origin: (origin) => (origins.includes(origin) ? origin : null), credentials: false }));

  // Cheap, unauthenticated, no database, no versions or environment details.
  app.get('/health', (c) => c.json({ status: 'ok' }));

  // Scheduled repricing (D-017). Records recommendations only; never calls Amazon.
  app.post('/jobs/reprice', async (c) => {
    if (!env.CRON_SECRET) return c.json({ error: 'Jobs are not configured' }, 503);
    if (!bearerMatches(c.req.header('authorization'), env.CRON_SECRET)) return c.json({ error: 'Unauthorized' }, 401);
    let store = deps.repriceStore;
    if (!store) {
      if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return c.json({ error: 'Jobs are not configured' }, 503);
      store = createSupabaseStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY);
    }
    const results = await runRepriceJob(store);
    const failed = results.some((r) => r.status === 'failed');
    // Counts only: no listing data in the response.
    return c.json({ ok: !failed, orgs: results.map(({ status, mode, counts, note }) => ({ status, mode, counts, note })) }, failed ? 500 : 200);
  });

  app.notFound((c) => c.json({ error: 'Not found' }, 404));
  app.onError((err, c) => {
    console.error('request failed', { path: c.req.path, message: err.message });
    return c.json({ error: 'Something went wrong' }, 500);
  });
  return app;
}
