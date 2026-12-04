import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { DataService, type AppSettings, type RemovalType } from '../core/data.service';
import { LabelPipe } from '../core/format';

interface Form {
  protection_days: number;
  max_loss_pct: number;
  max_cut_pct: number;
  removal_no_sale_window_days: number;
  removal_deny_snooze_days: number;
  removal_include_protected: boolean;
  removal_default_type: RemovalType;
}

@Component({
  selector: 'app-settings',
  imports: [FormsModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatButtonToggleModule, MatSlideToggleModule, LabelPipe],
  template: `
    <header class="page-head">
      <h1>Settings</h1>
      <p class="muted">Changes are recorded in the Activity Log.</p>
    </header>
    @if (s(); as st) {
      <section class="panel">
        <h2>Operating mode</h2>
        <p><strong>{{ st.operating_mode | label }}</strong>. The app is in monitoring mode and makes no price changes on Amazon. Approval and autonomous modes arrive in Phase 4.</p>
        <mat-slide-toggle [checked]="st.emergency_stop" (change)="setStop($event.checked)">
          Emergency stop: block every automated price change and removal submission
        </mat-slide-toggle>
      </section>

      <form class="panel form-grid" (ngSubmit)="save()">
        <h2>Profit protection</h2>
        <mat-form-field appearance="outline">
          <mat-label>Protection period (days)</mat-label>
          <input matInput type="number" name="pd" [(ngModel)]="f.protection_days" min="0" max="3650" required />
          <mat-hint>Never knowingly sell below break-even inside this window.</mat-hint>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Maximum loss (% of landed cost)</mat-label>
          <input matInput type="number" name="ml" [(ngModel)]="f.max_loss_pct" min="0" max="100" step="1" required />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Largest price cut per review (%)</mat-label>
          <input matInput type="number" name="mc" [(ngModel)]="f.max_cut_pct" min="0" max="50" step="0.5" required />
        </mat-form-field>

        <h2>Removal review</h2>
        <mat-form-field appearance="outline">
          <mat-label>Suggest removal after no sale for (days)</mat-label>
          <input matInput type="number" name="nw" [(ngModel)]="f.removal_no_sale_window_days" min="1" max="3650" required />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Hide a denied item for (days)</mat-label>
          <input matInput type="number" name="sn" [(ngModel)]="f.removal_deny_snooze_days" min="1" max="365" required />
        </mat-form-field>
        <div class="field">
          <span class="field-label">Default removal type</span>
          <mat-button-toggle-group name="dt" [(ngModel)]="f.removal_default_type" hideSingleSelectionIndicator>
            <mat-button-toggle value="dispose">Dispose</mat-button-toggle>
            <mat-button-toggle value="return_to_owner">Return to me</mat-button-toggle>
          </mat-button-toggle-group>
        </div>
        <mat-slide-toggle name="ip" [(ngModel)]="f.removal_include_protected">Also suggest items that are still inside their protection period</mat-slide-toggle>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <div><button mat-flat-button type="submit" [disabled]="busy()">Save settings</button></div>
      </form>
    } @else if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
  `,
})
export class SettingsPage implements OnInit {
  private readonly data = inject(DataService);
  private readonly snack = inject(MatSnackBar);
  protected readonly s = this.data.settings;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected f: Form = {
    protection_days: 90, max_loss_pct: 30, max_cut_pct: 3, removal_no_sale_window_days: 180,
    removal_deny_snooze_days: 30, removal_include_protected: false, removal_default_type: 'dispose',
  };

  async ngOnInit(): Promise<void> {
    try {
      const st = await this.data.loadSettings();
      if (st) this.fill(st);
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  private fill(st: AppSettings): void {
    this.f = {
      protection_days: st.protection_days,
      max_loss_pct: st.max_loss_bps / 100,
      max_cut_pct: st.max_cut_per_review_bps / 100,
      removal_no_sale_window_days: st.removal_no_sale_window_days,
      removal_deny_snooze_days: st.removal_deny_snooze_days,
      removal_include_protected: st.removal_include_protected,
      removal_default_type: st.removal_default_type,
    };
  }

  protected async save(): Promise<void> {
    const st = this.s();
    if (!st) return;
    const int = (v: number, lo: number, hi: number) => Number.isInteger(Number(v)) && v >= lo && v <= hi;
    if (!int(this.f.protection_days, 0, 3650) || !int(this.f.removal_no_sale_window_days, 1, 3650) || !int(this.f.removal_deny_snooze_days, 1, 365)
        || !(this.f.max_loss_pct >= 0 && this.f.max_loss_pct <= 100) || !(this.f.max_cut_pct >= 0 && this.f.max_cut_pct <= 50)) {
      this.error.set('Check the values: days must be whole numbers and percentages within range.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.data.saveSettings(st.org_id, {
        protection_days: this.f.protection_days,
        max_loss_bps: Math.round(this.f.max_loss_pct * 100),
        max_cut_per_review_bps: Math.round(this.f.max_cut_pct * 100),
        removal_no_sale_window_days: this.f.removal_no_sale_window_days,
        removal_deny_snooze_days: this.f.removal_deny_snooze_days,
        removal_include_protected: this.f.removal_include_protected,
        removal_default_type: this.f.removal_default_type,
      });
      this.snack.open('Settings saved.', 'OK', { duration: 3000 });
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected async setStop(on: boolean): Promise<void> {
    const st = this.s();
    if (!st) return;
    try {
      await this.data.saveSettings(st.org_id, { emergency_stop: on });
      this.snack.open(on ? 'Emergency stop is ON.' : 'Emergency stop is off.', 'OK', { duration: 3000 });
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
