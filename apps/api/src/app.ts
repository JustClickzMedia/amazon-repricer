import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { allowedOrigins, type Env } from './env.js';

/**
 * HTTP API. Phase 1 exposes only the health check; Amazon sync and job
 * endpoints arrive in Phase 2 (each protected by CRON_SECRET or a user JWT).
 */
export function createApp(env: Env): Hono {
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

  app.notFound((c) => c.json({ error: 'Not found' }, 404));
  app.onError((err, c) => {
    console.error('request failed', { path: c.req.path, message: err.message });
    return c.json({ error: 'Something went wrong' }, 500);
  });
  return app;
}
