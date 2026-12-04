import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { DomSanitizer, type SafeUrl } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';

/** Two-step verification is required for every account (owner/admin standard). */
@Component({
  selector: 'app-two-step',
  imports: [RouterLink, FormsModule, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <main id="main-content" class="auth-page">
      <mat-card class="auth-card">
        @if (auth.mfa() === 'needs_enrollment') {
          <h1>Set up two-step sign-in</h1>
          <p class="muted">Scan this code with an authenticator app (Google Authenticator, 1Password, Authy), then enter the 6-digit code.</p>
          @if (qr()) {
            <img class="qr" [src]="qr()" alt="QR code for your authenticator app" width="200" height="200" />
            <p class="muted small">Can't scan? Enter this key: <code>{{ secret() }}</code></p>
          }
        } @else {
          <h1>Enter your code</h1>
          <p class="muted">Open your authenticator app and enter the 6-digit code.</p>
        }
        <form (ngSubmit)="verify()">
          <mat-form-field appearance="outline">
            <mat-label>6-digit code</mat-label>
            <input matInput name="code" [(ngModel)]="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required />
          </mat-form-field>
          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }
          <button mat-flat-button type="submit" [disabled]="busy() || code.length !== 6">Verify</button>
          <button mat-button type="button" (click)="auth.signOut()">Use a different account</button>
        </form>
        <p class="auth-footer"><a routerLink="/accessibility">Accessibility</a></p>
      </mat-card>
    </main>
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
