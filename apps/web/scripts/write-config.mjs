// Writes public/config.json, the browser's runtime configuration.
// The static build itself contains no environment values, so the same build
// runs on any host; only this small file differs per environment.
// Only PUBLIC values belong here. Never add a secret key.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const rootEnv = resolve(here, '../../../.env');
const env = { ...process.env };

if (existsSync(rootEnv)) {
  for (const line of readFileSync(rootEnv, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const url = env.SUPABASE_URL ?? '';
const key = env.SUPABASE_PUBLISHABLE_KEY ?? '';
const onlyIfPresent = process.argv.includes('--if-env');

if (!url || !key) {
  if (onlyIfPresent) {
    console.log('write-config: SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY not set, keeping existing public/config.json');
    process.exit(0);
  }
  console.error('write-config: set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY');
  process.exit(1);
}
if (/service_role|sb_secret_/i.test(key)) {
  console.error('write-config: refusing to write a secret key into browser config');
  process.exit(1);
}

const config = {
  supabaseUrl: url,
  supabasePublishableKey: key,
  idleSignOutMinutes: Number(env.IDLE_SIGN_OUT_MINUTES ?? 30),
  environmentLabel: env.ENVIRONMENT_LABEL ?? (env.NODE_ENV === 'production' ? '' : 'Development · simulated data'),
};
writeFileSync(resolve(here, '../public/config.json'), JSON.stringify(config, null, 2) + '\n');
console.log('write-config: wrote public/config.json');
