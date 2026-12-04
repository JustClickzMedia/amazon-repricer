import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { APP_CONFIG } from '../core/app-config';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { LabelPipe } from '../core/format';
import { NAV_ITEMS } from '../core/nav';
import { ThemeService } from '../core/theme.service';

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet, RouterLink, RouterLinkActive, MatSidenavModule, MatToolbarModule, MatListModule,
    MatIconModule, MatButtonModule, MatTooltipModule, LabelPipe,
  ],
  template: `
    <mat-sidenav-container class="shell">
      <mat-sidenav #nav [mode]="isMobile() ? 'over' : 'side'" [opened]="!isMobile()" class="shell-nav">
        <div class="brand">
          <mat-icon>storefront</mat-icon>
          <span>Repricer</span>
        </div>
        <mat-nav-list>
          @for (item of navItems; track item.path) {
            <a mat-list-item [routerLink]="item.path" routerLinkActive="active-link" (click)="isMobile() && nav.close()">
              <mat-icon matListItemIcon>{{ item.icon }}</mat-icon>
              <span matListItemTitle>{{ item.label }}</span>
            </a>
          }
        </mat-nav-list>
      </mat-sidenav>
      <mat-sidenav-content>
        <mat-toolbar class="topbar">
          @if (isMobile()) {
            <button mat-icon-button (click)="nav.toggle()" aria-label="Open navigation"><mat-icon>menu</mat-icon></button>
          }
          <span class="mode-chip" [class.stop]="data.settings()?.emergency_stop">
            @if (data.settings()?.emergency_stop) {
              <mat-icon>block</mat-icon> Emergency stop on
            } @else {
              <mat-icon>visibility</mat-icon> {{ data.settings()?.operating_mode | label }} mode
            }
          </span>
          @if (config.environmentLabel) {
            <span class="env-chip">{{ config.environmentLabel }} · simulated data</span>
          }
          <span class="spacer"></span>
          <button mat-icon-button (click)="theme.cycle()" [matTooltip]="themeLabel()" [attr.aria-label]="themeLabel()">
            <mat-icon>{{ themeIcon() }}</mat-icon>
          </button>
          <button mat-icon-button (click)="auth.signOut()" matTooltip="Sign out" aria-label="Sign out">
            <mat-icon>logout</mat-icon>
          </button>
        </mat-toolbar>
        <main class="content"><router-outlet /></main>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
})
export class Shell {
  protected readonly navItems = NAV_ITEMS;
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  protected readonly data = inject(DataService);
  protected readonly config = inject(APP_CONFIG);
  protected readonly isMobile = toSignal(
    inject(BreakpointObserver).observe('(max-width: 900px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  protected readonly themeIcon = computed(() =>
    ({ system: 'brightness_auto', light: 'light_mode', dark: 'dark_mode' })[this.theme.choice()],
  );
  protected readonly themeLabel = computed(() => `Theme: ${this.theme.choice()} (click to change)`);

  constructor() {
    void this.data.loadSettings().catch(() => undefined);
  }
}
