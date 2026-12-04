import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, effect, inject } from '@angular/core';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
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
import { IdleWarningDialog } from './idle-warning-dialog';

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet, RouterLink, RouterLinkActive, MatSidenavModule, MatToolbarModule,
    MatIconModule, MatButtonModule, MatTooltipModule, LabelPipe,
  ],
  template: `
    <mat-sidenav-container class="shell">
      <mat-sidenav #nav [mode]="isMobile() ? 'over' : 'side'" [opened]="!isMobile()" class="shell-nav">
        <div class="nav-top">
          <a class="brand" routerLink="/dashboard" (click)="isMobile() && nav.close()">
            <span class="brand-mark" aria-hidden="true"><mat-icon>sell</mat-icon></span>
            <span>Repricer</span>
          </a>
          <nav aria-label="Main" class="nav-list">
            @for (item of navItems; track item.path) {
              <a class="nav-link" [routerLink]="item.path" routerLinkActive="active-link" ariaCurrentWhenActive="page" (click)="isMobile() && nav.close()">
                <mat-icon aria-hidden="true">{{ item.icon }}</mat-icon>
                <span>{{ item.label }}</span>
              </a>
            }
          </nav>
        </div>
        <div class="nav-footer">
          <a class="nav-link" routerLink="/accessibility"><mat-icon aria-hidden="true">accessibility_new</mat-icon><span>Accessibility</span></a>
        </div>
      </mat-sidenav>
      <mat-sidenav-content>
        <mat-toolbar class="topbar" role="banner">
          @if (isMobile()) {
            <button mat-icon-button (click)="nav.toggle()" aria-label="Open navigation menu" [attr.aria-expanded]="nav.opened"><mat-icon>menu</mat-icon></button>
          }
          <span class="mode-chip" [class.stop]="data.settings()?.emergency_stop">
            @if (data.settings()?.emergency_stop) {
              <mat-icon aria-hidden="true">block</mat-icon> Emergency stop on
            } @else {
              <mat-icon aria-hidden="true">visibility</mat-icon> {{ data.settings()?.operating_mode | label }} mode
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
        <main id="main-content" class="content"><router-outlet /></main>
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

  private readonly dialog = inject(MatDialog);
  private idleRef: MatDialogRef<IdleWarningDialog, string> | null = null;

  constructor() {
    void this.data.loadSettings().catch(() => undefined);
    effect(() => {
      if (this.auth.idleWarning() && !this.idleRef) {
        this.idleRef = this.dialog.open<IdleWarningDialog, unknown, string>(IdleWarningDialog, {
          role: 'alertdialog', ariaLabelledBy: 'idle-title', ariaDescribedBy: 'idle-desc', width: '420px',
        });
        this.idleRef.afterClosed().subscribe((choice) => {
          this.idleRef = null;
          if (choice === 'signout') void this.auth.signOut();
          else if (this.auth.idleWarning()) this.auth.staySignedIn(); // "Stay" or Escape keeps the session
        });
      } else if (!this.auth.idleWarning() && this.idleRef) {
        this.idleRef.close();
      }
    });
  }
}
