import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../core/app-config';
import { ThemeService } from '../core/theme.service';

/** Frame for signed-out pages (sign-in, two-step): top bar, centered content, footer. */
@Component({
  selector: 'app-auth-layout',
  imports: [MatIconModule, RouterLink],
  template: `
    <div class="auth-frame">
      <header class="auth-topbar">
        <div class="auth-topbar-inner">
          <a class="brand" routerLink="/login">
            <span class="brand-mark"><mat-icon aria-hidden="true">sell</mat-icon></span>
            <span>Repricer</span>
          </a>
          <div class="auth-topbar-actions">
            @if (config.environmentLabel) { <span class="env-chip">{{ config.environmentLabel }}</span> }
            <button type="button" class="icon-button" (click)="theme.cycle()" [attr.aria-label]="themeLabel()" [title]="themeLabel()">
              <mat-icon aria-hidden="true">{{ themeIcon() }}</mat-icon>
            </button>
          </div>
        </div>
      </header>
      <main id="main-content" tabindex="-1" class="auth-main">
        <ng-content />
      </main>
      <footer class="auth-bottom">
        <div class="auth-bottom-inner">
          <a class="footer-link" routerLink="/accessibility"><mat-icon aria-hidden="true">accessibility_new</mat-icon> Accessibility</a>
          <span class="muted small">Single-operator private workspace</span>
        </div>
      </footer>
    </div>
  `,
})
export class AuthLayout {
  protected readonly config = inject(APP_CONFIG);
  protected readonly theme = inject(ThemeService);
  protected readonly themeIcon = computed(() => ({ system: 'brightness_auto', light: 'light_mode', dark: 'dark_mode' })[this.theme.choice()]);
  protected readonly themeLabel = computed(() => `Theme: ${this.theme.choice()} (click to change)`);
}
