import { SelectionModel } from '@angular/cdk/collections';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialog, type ConfirmData, type ConfirmResult } from '../core/confirm-dialog';
import { DataService, type ListingOverview, type RemovalCandidate, type RemovalType } from '../core/data.service';
import { CentsPipe, LabelPipe } from '../core/format';

interface Row {
  c: RemovalCandidate;
  l: ListingOverview | undefined;
  type: RemovalType;
  qty: number;
}

const TYPE_LABEL: Record<RemovalType, string> = { dispose: 'Dispose', return_to_owner: 'Return to me' };

/**
 * Removal Review (guardrail 16): the app only SUGGESTS removals. Nothing is
 * removed unless the owner clicks Approve on that item and confirms.
 */
@Component({
  selector: 'app-removal-review',
  imports: [
    FormsModule, MatButtonModule, MatButtonToggleModule, MatCheckboxModule, MatFormFieldModule, MatInputModule,
    MatIconModule, MatTabsModule, CentsPipe, LabelPipe,
  ],
  template: `
    <header class="page-head">
      <h1>Removal Review</h1>
      <p class="muted">
        Items with no sale in {{ windowDays() }} days. Nothing is removed until you approve it.
        Default removal type: <strong>{{ typeLabel(defaultType()) }}</strong> (change it in Settings).
      </p>
    </header>
    <div class="banner">
      <mat-icon>info</mat-icon>
      <span>Simulated data. Approvals are recorded now; sending removal orders to Amazon is switched on in a later phase, after API approval.</span>
    </div>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

    <mat-tab-group (selectedIndexChange)="tab.set($event)">
      <mat-tab [label]="'Waiting for you (' + rows().length + ')'">
        @if (rows().length) {
          <div class="bulk-bar">
            <mat-checkbox [checked]="allSelected()" [indeterminate]="selection.hasValue() && !allSelected()" (change)="toggleAll()">Select all</mat-checkbox>
            <span class="spacer"></span>
            @if (selection.hasValue()) {
              <span class="muted small">{{ selection.selected.length }} selected</span>
              <button mat-stroked-button (click)="bulkType('dispose')">Set to Dispose</button>
              <button mat-stroked-button (click)="bulkType('return_to_owner')">Set to Return to me</button>
              <button mat-stroked-button (click)="bulkDeny()"><mat-icon>close</mat-icon> Deny selected</button>
              <button mat-flat-button class="danger" (click)="bulkApprove()"><mat-icon>check</mat-icon> Approve selected</button>
            }
          </div>
        } @else if (!loading()) {
          <div class="empty-state"><mat-icon>check_circle</mat-icon><p>No removal suggestions right now.</p></div>
        }
        <div class="cards">
          @for (r of rows(); track r.c.id) {
            <article class="removal-card" [class.selected]="selection.isSelected(r)">
              <div class="card-top">
                <mat-checkbox [checked]="selection.isSelected(r)" (change)="selection.toggle(r)" [attr.aria-label]="'Select ' + (r.l?.seller_sku ?? '')"></mat-checkbox>
                <div class="card-title">
                  <strong>{{ r.l?.title ?? 'Unknown listing' }}</strong>
                  <span class="muted small">{{ r.l?.seller_sku }} · {{ r.l?.asin }} · {{ r.l?.condition | label }}</span>
                </div>
              </div>
              <p class="reason">{{ r.c.reason }}</p>
              <dl class="facts">
                <div><dt>Units</dt><dd>{{ r.c.available_units }}</dd></div>
                <div><dt>Capital tied up</dt><dd>{{ r.c.capital_tied_cents | cents }}</dd></div>
                <div><dt>Storage / month</dt><dd>{{ r.c.monthly_storage_cents | cents }}</dd></div>
                <div><dt>Current price</dt><dd>{{ r.l?.price_cents | cents }}</dd></div>
                <div><dt>Est. if kept on clearance</dt><dd>{{ r.c.est_clearance_recovery_cents | cents }}</dd></div>
                <div><dt>Est. fee: dispose</dt><dd>{{ feeFor(r, 'dispose') | cents }}</dd></div>
                <div><dt>Est. fee: return</dt><dd>{{ feeFor(r, 'return_to_owner') | cents }}</dd></div>
              </dl>
              <div class="decision">
                <mat-button-toggle-group [(ngModel)]="r.type" [attr.aria-label]="'Removal type for ' + (r.l?.seller_sku ?? '')" hideSingleSelectionIndicator>
                  <mat-button-toggle value="dispose">Dispose</mat-button-toggle>
                  <mat-button-toggle value="return_to_owner">Return to me</mat-button-toggle>
                </mat-button-toggle-group>
                <mat-form-field appearance="outline" class="qty">
                  <mat-label>Quantity</mat-label>
                  <input matInput type="number" [(ngModel)]="r.qty" [min]="1" [max]="r.c.available_units" />
                </mat-form-field>
                <span class="spacer"></span>
                <button mat-stroked-button (click)="deny([r])"><mat-icon>close</mat-icon> Deny</button>
                <button mat-flat-button class="danger" (click)="approve([r])"><mat-icon>check</mat-icon> Approve</button>
              </div>
            </article>
          }
        </div>
      </mat-tab>
      <mat-tab label="Decided">
        <div class="cards">
          @for (c of decided(); track c.id) {
            <article class="removal-card compact">
              <strong>{{ listingFor(c.listing_id)?.title ?? c.listing_id }}</strong>
              <span class="muted small">
                {{ c.status | label }} · {{ typeLabel(c.removal_type) }} · {{ c.quantity }} units · {{ c.decided_at?.slice(0, 10) }}
                @if (c.status === 'denied' && c.snoozed_until) { · hidden until {{ c.snoozed_until.slice(0, 10) }} }
              </span>
              @if (c.deny_reason) { <span class="small">Reason: {{ c.deny_reason }}</span> }
            </article>
          } @empty {
            <div class="empty-state"><p class="muted">No decisions yet.</p></div>
          }
        </div>
      </mat-tab>
    </mat-tab-group>
  `,
})
export class RemovalReviewPage implements OnInit {
  private readonly data = inject(DataService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  protected readonly rows = signal<Row[]>([]);
  protected readonly decided = signal<RemovalCandidate[]>([]);
  protected readonly listings = signal(new Map<string, ListingOverview>());
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly tab = signal(0);
  protected readonly selection = new SelectionModel<Row>(true, []);
  protected readonly windowDays = computed(() => this.data.settings()?.removal_no_sale_window_days ?? 180);
  protected readonly defaultType = computed<RemovalType>(() => this.data.settings()?.removal_default_type ?? 'dispose');

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected typeLabel(t: RemovalType): string {
    return TYPE_LABEL[t];
  }

  protected listingFor(id: string): ListingOverview | undefined {
    return this.listings().get(id);
  }

  /** Fee estimates are stored for the full suggested quantity; scale to the chosen quantity. */
  protected feeFor(r: Row, t: RemovalType): number | null {
    const total = t === 'dispose' ? r.c.est_dispose_fee_cents : r.c.est_return_fee_cents;
    if (total === null || r.c.available_units === 0) return null;
    return Math.ceil((total / r.c.available_units) * this.clampQty(r));
  }

  protected allSelected(): boolean {
    return this.rows().length > 0 && this.rows().every((r) => this.selection.isSelected(r));
  }

  protected toggleAll(): void {
    if (this.allSelected()) this.selection.clear();
    else this.selection.select(...this.rows());
  }

  protected bulkType(t: RemovalType): void {
    for (const r of this.selection.selected) r.type = t;
    this.rows.update((rows) => [...rows]);
  }

  protected bulkApprove(): Promise<void> {
    return this.approve(this.selection.selected);
  }

  protected bulkDeny(): Promise<void> {
    return this.deny(this.selection.selected);
  }

  protected async approve(rows: Row[]): Promise<void> {
    if (!rows.length) return;
    const disposeCount = rows.filter((r) => r.type === 'dispose').reduce((n, r) => n + this.clampQty(r), 0);
    const returnCount = rows.filter((r) => r.type === 'return_to_owner').reduce((n, r) => n + this.clampQty(r), 0);
    const lines = rows.length === 1 && rows[0]
      ? [`${this.typeLabel(rows[0].type)} ${this.clampQty(rows[0])} unit(s) of ${rows[0].l?.seller_sku}: ${rows[0].l?.title}.`]
      : [`${rows.length} items selected.`];
    if (disposeCount) lines.push(`${disposeCount} unit(s) will be DISPOSED. Amazon destroys disposed units and they cannot be recovered.`);
    if (returnCount) lines.push(`${returnCount} unit(s) will be returned to the address in Settings.`);
    lines.push('Treat this as final once it is sent to Amazon.');
    const ok = await this.confirm({ title: 'Approve removal?', lines, confirmLabel: 'Approve removal', danger: true });
    if (!ok) return;
    await this.save(rows, 'approved');
  }

  protected async deny(rows: Row[]): Promise<void> {
    if (!rows.length) return;
    const snooze = this.data.settings()?.removal_deny_snooze_days ?? 30;
    const result = await this.confirm({
      title: rows.length === 1 ? 'Deny this removal?' : `Deny ${rows.length} removals?`,
      lines: [`The item stays listed and repricing continues. It won't be suggested again for ${snooze} days.`],
      confirmLabel: 'Deny',
      reasonLabel: 'Reason (optional)',
    });
    if (!result) return;
    await this.save(rows, 'denied', result.reason);
  }

  private clampQty(r: Row): number {
    const q = Math.floor(Number(r.qty) || 0);
    return Math.min(Math.max(q, 1), r.c.available_units);
  }

  private async confirm(data: ConfirmData): Promise<ConfirmResult> {
    return firstValueFrom(this.dialog.open<ConfirmDialog, ConfirmData, ConfirmResult>(ConfirmDialog, { data, width: '480px' }).afterClosed());
  }

  private async save(rows: Row[], decision: 'approved' | 'denied', reason?: string): Promise<void> {
    this.error.set(null);
    let done = 0;
    for (const r of rows) {
      try {
        await this.data.decideRemoval(r.c.id, decision, r.type, this.clampQty(r), reason);
        done++;
      } catch (e) {
        this.error.set((e as Error).message);
      }
    }
    this.snack.open(`${done} item(s) ${decision === 'approved' ? 'approved for removal' : 'denied'}.`, 'OK', { duration: 4000 });
    this.selection.clear();
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [pending, decided, listings] = await Promise.all([
        this.data.removalCandidates('pending'),
        this.data.removalCandidates('decided'),
        this.data.listings(),
      ]);
      const byId = new Map(listings.map((l) => [l.id, l]));
      this.listings.set(byId);
      this.rows.set(pending.map((c) => ({ c, l: byId.get(c.listing_id), type: c.removal_type, qty: c.quantity })));
      this.decided.set(decided);
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }
}
