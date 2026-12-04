import { DestroyRef, Injectable, NgZone, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Session } from '@supabase/supabase-js';
import { APP_CONFIG } from './app-config';
import { SupabaseService } from './supabase.service';

export type MfaState = 'unknown' | 'needs_enrollment' | 'needs_verification' | 'verified';

/**
 * Sign-in, MFA and idle sign-out. Authorization is enforced by the database
 * (RLS); this service only decides which screen to show.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  private readonly zone = inject(NgZone);

  readonly session = signal<Session | null>(null);
  readonly ready = signal(false);
  readonly mfa = signal<MfaState>('unknown');
  readonly email = computed(() => this.session()?.user.email ?? '');
  /** True during the final 2 minutes before idle sign-out (WCAG 2.2.1: warn and allow extending). */
  readonly idleWarning = signal(false);
  readonly warningSeconds = 120;

  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private warnTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly activityEvents = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
  // While the warning is showing, only "Stay signed in" extends the session.
  private readonly onActivity = () => {
    if (!this.idleWarning()) this.resetIdleTimer();
  };

  constructor() {
    void this.supabase.auth.getSession().then(async ({ data }) => {
      this.session.set(data.session);
      await this.refreshMfaState();
      this.ready.set(true);
      this.toggleIdleWatch();
    });
    this.supabase.auth.onAuthStateChange((_event, session) => {
      this.session.set(session);
      void this.refreshMfaState();
      this.toggleIdleWatch();
    });
    inject(DestroyRef).onDestroy(() => this.stopIdleWatch());
  }

  async signInWithPassword(email: string, password: string): Promise<string | null> {
    const { error } = await this.supabase.auth.signInWithPassword({ email: email.trim(), password });
    // Same message for every failure so the form never reveals whether an account exists.
    return error ? 'Sign-in failed. Check your email and password.' : null;
  }

  async sendMagicLink(email: string): Promise<void> {
    // shouldCreateUser: false; accounts are created by invitation only.
    await this.supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/` },
    });
  }

  /** Called from the idle warning dialog. */
  staySignedIn(): void {
    this.idleWarning.set(false);
    this.resetIdleTimer();
  }

  async signOut(reason?: 'idle'): Promise<void> {
    this.idleWarning.set(false);
    await this.supabase.auth.signOut();
    this.mfa.set('unknown');
    await this.router.navigate(['/login'], { queryParams: reason ? { reason } : {} });
  }

  async refreshMfaState(): Promise<void> {
    if (!this.session()) {
      this.mfa.set('unknown');
      return;
    }
    const { data, error } = await this.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) {
      this.mfa.set('unknown');
      return;
    }
    if (data.currentLevel === 'aal2') this.mfa.set('verified');
    else if (data.nextLevel === 'aal2') this.mfa.set('needs_verification');
    else this.mfa.set('needs_enrollment');
  }

  async enrollTotp(): Promise<{ factorId: string; qrSvg: string; secret: string } | { error: string }> {
    // Remove any unfinished enrollment first so retries don't pile up.
    const factors = await this.supabase.auth.mfa.listFactors();
    for (const f of factors.data?.all ?? []) {
      if (f.status === 'unverified') await this.supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await this.supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator app' });
    if (error || !data) return { error: 'Could not start two-step setup. Try again.' };
    return { factorId: data.id, qrSvg: data.totp.qr_code, secret: data.totp.secret };
  }

  async verifyTotp(code: string, factorId?: string): Promise<string | null> {
    let id = factorId;
    if (!id) {
      const factors = await this.supabase.auth.mfa.listFactors();
      id = factors.data?.totp[0]?.id;
    }
    if (!id) return 'No authenticator is set up.';
    const { error } = await this.supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.trim() });
    if (error) return 'That code did not work. Try the newest code.';
    await this.refreshMfaState();
    return null;
  }

  private toggleIdleWatch(): void {
    if (this.session()) this.startIdleWatch();
    else this.stopIdleWatch();
  }

  private startIdleWatch(): void {
    this.zone.runOutsideAngular(() => {
      for (const e of this.activityEvents) window.addEventListener(e, this.onActivity, { passive: true });
    });
    this.resetIdleTimer();
  }

  private stopIdleWatch(): void {
    for (const e of this.activityEvents) window.removeEventListener(e, this.onActivity);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.warnTimer) clearTimeout(this.warnTimer);
    this.idleTimer = null;
    this.warnTimer = null;
    this.idleWarning.set(false);
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.warnTimer) clearTimeout(this.warnTimer);
    const total = this.config.idleSignOutMinutes * 60_000;
    this.warnTimer = setTimeout(() => this.zone.run(() => this.idleWarning.set(true)), total - this.warningSeconds * 1000);
    this.idleTimer = setTimeout(() => this.zone.run(() => void this.signOut('idle')), total);
  }
}
