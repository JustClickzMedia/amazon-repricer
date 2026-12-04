import { InjectionToken } from '@angular/core';

/** Public runtime configuration loaded from /config.json before bootstrap. */
export interface AppConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
  idleSignOutMinutes: number;
  environmentLabel: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');

export function parseAppConfig(raw: unknown): AppConfig {
  if (!raw || typeof raw !== 'object') throw new Error('config.json is missing or not an object');
  const r = raw as Record<string, unknown>;
  const url = r['supabaseUrl'];
  const key = r['supabasePublishableKey'];
  if (typeof url !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) {
    throw new Error('config.json: supabaseUrl must be https://<ref>.supabase.co');
  }
  if (typeof key !== 'string' || key.length < 20) throw new Error('config.json: supabasePublishableKey is missing');
  if (/service_role|sb_secret_/i.test(key)) throw new Error('config.json contains a secret key; refusing to start');
  const idle = Number(r['idleSignOutMinutes'] ?? 30);
  return {
    supabaseUrl: url,
    supabasePublishableKey: key,
    idleSignOutMinutes: Number.isFinite(idle) && idle >= 5 && idle <= 240 ? idle : 30,
    environmentLabel: typeof r['environmentLabel'] === 'string' ? r['environmentLabel'] : '',
  };
}
