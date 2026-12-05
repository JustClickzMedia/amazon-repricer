import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { AuthLayout } from '../layout/auth-layout';

/**
 * Sign in (Stitch "login" design). Email + password, then two-step
 * verification. "Forgot password?" emails a one-time sign-in link (Supabase
 * OTP); the account never reveals whether an email exists.
 * Deliberately no "keep me signed in": the idle sign-out (docs/SECURITY-ARCHITECTURE.md)
 * applies to every session.
 */
@Component({
  selector: 'app-login',
  imports: [FormsModule, MatIconModule, AuthLayout],
  template: `
    <app-auth-layout>
      <section class="signin-card" aria-labelledby="signin-heading">
        <header class="signin-head">
          <h1 id="signin-heading">Sign in</h1>
          <p class="muted">Private FBA inventory and repricing workspace.</p>
        </header>

        @if (reason() === 'idle') {
          <p class="notice" role="status">You were signed out after a period of inactivity.</p>
        }
        @if (linkSent()) {
          <p class="notice" role="status">If that email has an account, a sign-in link is on its way. It works once and expires soon.</p>
        }

        <form class="signin-form" (ngSubmit)="signIn()" #f="ngForm" novalidate>
          <div class="field">
            <label for="email">Email</label>
            <input id="email" name="email" type="email" [(ngModel)]="email" required autocomplete="username" maxlength="254"
              [attr.aria-invalid]="!!error() || null" [attr.aria-describedby]="error() ? 'signin-error' : null" />
          </div>

          <div class="field">
            <div class="field-row">
              <label for="password">Password</label>
              <button type="button" class="text-link" (click)="forgot()" [disabled]="busy()">Forgot password?</button>
            </div>
            <div class="password-wrap">
              <input id="password" name="password" [type]="showPassword() ? 'text' : 'password'" [(ngModel)]="password" required
                autocomplete="current-password" maxlength="200"
                [attr.aria-invalid]="(!!error() && !emailOnly()) || null" [attr.aria-describedby]="error() && !emailOnly() ? 'signin-error' : null" />
              <button type="button" class="icon-button reveal" (click)="showPassword.set(!showPassword())"
                [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'" [attr.aria-pressed]="showPassword()">
                <mat-icon aria-hidden="true">{{ showPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
              </button>
            </div>
          </div>

          @if (error()) {
            <p id="signin-error" class="error" role="alert">{{ error() }}</p>
          }

          <button type="submit" class="pill-button" [disabled]="busy() || !f.valid">
            <mat-icon aria-hidden="true">lock</mat-icon> {{ busy() ? 'Signing in…' : 'Sign in' }}
          </button>
        </form>
      </section>
    </app-auth-layout>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly reason = input<string>();
  protected email = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly linkSent = signal(false);
  protected readonly showPassword = signal(false);
  /** True when the current error is only about the email field. */
  protected readonly emailOnly = signal(false);

  protected async signIn(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.emailOnly.set(false);
    this.linkSent.set(false);
    const err = await this.auth.signInWithPassword(this.email, this.password);
    this.password = '';
    this.showPassword.set(false);
    this.busy.set(false);
    if (err) this.error.set(err);
    else await this.router.navigate(['/two-step']);
  }

  /** Emails a one-time sign-in link; same message whether or not the account exists. */
  protected async forgot(): Promise<void> {
    this.error.set(null);
    this.emailOnly.set(false);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email.trim())) {
      this.emailOnly.set(true);
      this.error.set('Enter your email first, then choose "Forgot password?" to get a sign-in link.');
      document.getElementById('email')?.focus();
      return;
    }
    this.busy.set(true);
    await this.auth.sendMagicLink(this.email);
    this.busy.set(false);
    this.linkSent.set(true);
  }
}
