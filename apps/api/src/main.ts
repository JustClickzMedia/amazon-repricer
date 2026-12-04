import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadEnv } from './env.js';

const env = loadEnv();
const app = createApp(env);

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`api listening on :${info.port} (live Amazon writes: ${env.SPAPI_LIVE_WRITES_ENABLED ? 'ON' : 'off'})`);
});
