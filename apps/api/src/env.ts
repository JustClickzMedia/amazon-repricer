import { z } from 'zod';

/**
 * Server configuration, validated at startup (portability rule 7).
 * Secrets are optional in Phase 1 so the server boots before Amazon access exists;
 * each feature checks for the secret it needs and refuses to run without it.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  APP_URL: z.url().default('http://localhost:4200'),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:4200'),
  SUPABASE_URL: z.url().optional(),
  SUPABASE_SECRET_KEY: z.string().min(20).optional(),
  CRON_SECRET: z.string().min(32).optional(),
  SPAPI_REGION: z.enum(['na', 'eu', 'fe']).default('na'),
  SPAPI_MARKETPLACE_ID: z.string().default('ATVPDKIKX0DER'),
  SPAPI_LWA_CLIENT_ID: z.string().optional(),
  SPAPI_LWA_CLIENT_SECRET: z.string().optional(),
  SPAPI_LWA_REFRESH_TOKEN: z.string().optional(),
  // Guardrail 9: live Amazon writes are refused unless this is exactly "true".
  SPAPI_LIVE_WRITES_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    // Never print values: only the names of the invalid variables.
    const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${names}`);
  }
  if (parsed.data.NODE_ENV === 'test' && parsed.data.SPAPI_LIVE_WRITES_ENABLED) {
    throw new Error('Live Amazon writes cannot be enabled in tests');
  }
  return parsed.data;
}

export function allowedOrigins(env: Env): string[] {
  return env.CORS_ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
}
