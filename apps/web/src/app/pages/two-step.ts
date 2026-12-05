import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, type SafeUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { AuthLayout } from '../layout/auth-layout';

/** Two-step verification is required for every account (owner/admin standard). */
@Component({
  selector: 'app-two-step',
  imports: [FormsModule, AuthLayout],
  template: `
    <app-auth-layout>
      <section class="signin-card" aria-labelledby="twostep-heading">
        @if (auth.mfa() === 'needs_enrollment') {
          <h1 id="twostep-heading">Set up two-step sign-in</h1>
          <p class="muted">Scan this code with an authenticator app (Google Authenticator, 1Password, Authy), then enter the 6-digit code.</p>
          @if (qr()) {
            <img class="qr" [src]="qr()" alt="QR code for your authenticator app" width="200" height="200" />
            <p class="muted small">Can't scan? Enter this key: <code>{{ secret() }}</code></p>
          }
        } @else {
          <h1 id="twostep-heading">Enter your code</h1>
          <p class="muted">Open your authenticator app and enter the 6-digit code.</p>
        }
        <form class="signin-form" (ngSubmit)="verify()">
          <div class="field">
            <label for="code">6-digit code</label>
            <input id="code" name="code" [(ngModel)]="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required
              [attr.aria-invalid]="!!error() || null" [attr.aria-describedby]="error() ? 'code-error' : null" />
          </div>
          @if (error()) {
            <p id="code-error" class="error" role="alert">{{ error() }}</p>
          }
          <button type="submit" class="pill-button" [disabled]="busy() || code.length !== 6">Verify</button>
          <button type="button" class="text-link center" (click)="auth.signOut()">Use a different account</button>
        </form>
      </section>
    </app-auth-layout>
  `,
})
export class TwoStepPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  protected code = '';
  protected readonly qr = signal<SafeUrl | null>(null);
  protected readonly secret = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  private factorId: string | undefined;

  async ngOnInit(): Promise<void> {
    await this.auth.refreshMfaState();
    if (this.auth.mfa() === 'needs_enrollment') {
      const result = await this.auth.enrollTotp();
      if ('error' in result) {
        this.error.set(result.error);
        return;
      }
      this.factorId = result.factorId;
      this.secret.set(result.secret);
      // Supabase returns the QR as an SVG data URL generated locally (no external request).
      this.qr.set(this.sanitizer.bypassSecurityTrustUrl(result.qrSvg));
    }
  }

  protected async verify(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    const err = await this.auth.verifyTotp(this.code, this.factorId);
    this.busy.set(false);
    this.code = '';
    if (err) this.error.set(err);
    else await this.router.navigate(['/']);
  }
}
