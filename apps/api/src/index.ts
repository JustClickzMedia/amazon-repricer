import { createApp } from './app.js';
import { loadEnv } from './env.js';

/**
 * Fetch-handler entry point: exports the Hono app as the default export, the
 * shape serverless hosts (Vercel, Netlify, Cloudflare, Deno) call directly.
 * No host SDK is imported. Long-running hosts and Docker use main.ts instead.
 */
const app = createApp(loadEnv());
export default app;
