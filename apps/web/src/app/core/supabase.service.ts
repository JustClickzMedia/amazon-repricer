import { Injectable, inject } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { APP_CONFIG } from './app-config';

/**
 * The only place the browser talks to Supabase (portability rule 13).
 * Uses the publishable key; every query is limited by row-level security.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly config = inject(APP_CONFIG);
  readonly client: SupabaseClient = createClient(this.config.supabaseUrl, this.config.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
}
