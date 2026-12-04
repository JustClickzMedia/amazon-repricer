import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [RouterLink, FormsModule, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <main id="main-content" class="auth-page">
      <mat-card class="auth-card">
        <h1>Sign in</h1>
        <p class="muted">Amazon inventory and repricing</p>
        @if (reason() === 'idle') {
          <p class="notice" role="status">You were signed out after a period of inactivity.</p>
        }
        @if (linkSent()) {
          <p class="notice" role="status">If that email has an account, a sign-in link is on its way.</p>
        }
        <form (ngSubmit)="signIn()" #f="ngForm">
          <mat-form-field appearance="outline">
            <mat-label>Email</mat-label>
            <input matInput type="email" name="email" [(ngModel)]="email" required autocomplete="username" maxlength="254" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Password</mat-label>
            <input matInput type="password" name="password" [(ngModel)]="password" required autocomplete="current-password" maxlength="200" />
          </mat-form-field>
          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }
          <button mat-flat-button type="submit" [disabled]="busy() || !f.valid">Sign in</button>
          <button mat-button type="button" (click)="magicLink()" [disabled]="busy() || !email">Email me a sign-in link</button>
        </form>
        <p class="auth-footer"><a routerLink="/accessibility">Accessibility</a></p>
      </mat-card>
    </main>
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

  protected async signIn(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    const err = await this.auth.signInWithPassword(this.email, this.password);
    this.password = '';
    this.busy.set(false);
    if (err) this.error.set(err);
    else await this.router.navigate(['/two-step']);
  }

  protected async magicLink(): Promise<void> {
    this.busy.set(true);
    await this.auth.sendMagicLink(this.email);
    this.busy.set(false);
    this.linkSent.set(true);
  }
}
