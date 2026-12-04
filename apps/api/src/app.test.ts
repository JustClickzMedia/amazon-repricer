import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadEnv } from './env.js';

const env = loadEnv({ NODE_ENV: 'test', CORS_ALLOWED_ORIGINS: 'https://app.example.test' });

describe('api', () => {
  it('health returns ok with no details', async () => {
    const res = await createApp(env).request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('sends security headers', async () => {
    const res = await createApp(env).request('/health');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('strict-transport-security')).toContain('max-age');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('permissions-policy')).toBeTruthy();
  });

  it('CORS fails closed for unknown origins', async () => {
    const app = createApp(env);
    const good = await app.request('/health', { headers: { Origin: 'https://app.example.test' } });
    const bad = await app.request('/health', { headers: { Origin: 'https://evil.example.test' } });
    expect(good.headers.get('access-control-allow-origin')).toBe('https://app.example.test');
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('live Amazon writes default to off and cannot be enabled in tests', () => {
    expect(env.SPAPI_LIVE_WRITES_ENABLED).toBe(false);
    expect(() => loadEnv({ NODE_ENV: 'test', SPAPI_LIVE_WRITES_ENABLED: 'true' })).toThrow();
  });

  it('reports invalid variable names without values', () => {
    expect(() => loadEnv({ PORT: 'not-a-port', CRON_SECRET: 'short' })).toThrow(/PORT, CRON_SECRET|CRON_SECRET, PORT/);
  });
});
