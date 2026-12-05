import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { DataService, type ListingOverview } from '../core/data.service';
import { BpsPipe, CentsPipe, LabelPipe } from '../core/format';
import { REASON_TEXT, previewListing, settingsFrom, type PreviewResult } from '../core/pricing-preview';

type Filter = 'all' | 'change' | 'hold' | 'skip';

interface Row {
  sku: string;
  title: string;
  enabled: boolean;
  stage: string | null;
  action: 'change' | 'hold' | 'skip';
  current: number | null;
  recommended: number | null;
  changeBps: number | null;
  floor: number | null;
  ceiling: number | null;
  profit: number | null;
  roi: number | null;
  reasons: string[];
  order: number;
}

const ACTION_ORDER = { change: 0, skip: 1, hold: 2 } as const;

/**
 * Repricing Recommendations (preview). Runs the deterministic engine from
 * @repricer/core on the account's data and shows what it would do. Read-only:
 * nothing is saved and nothing is sent to Amazon from this screen.
 */
@Component({
  selector: 'app-recommendations',
  imports: [MatButtonToggleModule, MatIconModule, MatTableModule, MatSortModule, MatPaginatorModule, CentsPipe, BpsPipe, LabelPipe],
  template: `
    <header class="page-head">
      <h1>Repricing Recommendations</h1>
      <p class="muted">What the pricing engine would do with each item right now, and why.</p>
    </header>
    <div class="banner">
      <mat-icon aria-hidden="true">info</mat-icon>
      <span>Preview on simulated data. Nothing is saved or sent to Amazon from this screen. Each item is judged as of its latest market prices, the way the scheduled job will run it.</span>
    </div>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (emergencyStop()) { <p class="error" role="alert">Emergency stop is on: the engine will not change any price.</p> }

    <section class="tiles" aria-label="Recommendation summary">
      <article class="tile accent"><h2 class="tile-label">Price changes</h2><p class="tile-value">{{ counts().change }}</p></article>
      <article class="tile"><h2 class="tile-label">Holding</h2><p class="tile-value">{{ counts().hold }}</p></article>
      <article class="tile warn">
        <div class="tile-head"><h2 class="tile-label">Skipped</h2><mat-icon aria-hidden="true">warning</mat-icon></div>
        <p class="tile-value">{{ counts().skip }}</p>
      </article>
      <article class="tile"><h2 class="tile-label">Repricing switched on</h2><p class="tile-value">{{ counts().enabled }} of {{ counts().total }}</p></article>
    </section>

    <div class="filter-bar">
      <mat-button-toggle-group [value]="filter()" (change)="setFilter($event.value)" aria-label="Show recommendations">
        <mat-button-toggle value="all">All ({{ counts().total }})</mat-button-toggle>
        <mat-button-toggle value="change">Changes ({{ counts().change }})</mat-button-toggle>
        <mat-button-toggle value="hold">Holds ({{ counts().hold }})</mat-button-toggle>
        <mat-button-toggle value="skip">Skipped ({{ counts().skip }})</mat-button-toggle>
      </mat-button-toggle-group>
    </div>

    <div class="table-wrap" tabindex="0" role="region" aria-label="Recommendations table, scrolls">
      <table mat-table [dataSource]="source" matSort matSortActive="order" matSortDirection="asc" class="data-table" aria-label="Repricing recommendations">
        <ng-container matColumnDef="title">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Item</th>
          <td mat-cell *matCellDef="let r" class="title-cell">{{ r.title }}<div class="muted small">{{ r.sku }}@if (!r.enabled) { · repricing off }</div></td>
        </ng-container>
        <ng-container matColumnDef="order">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Decision</th>
          <td mat-cell *matCellDef="let r"><span class="pill" [class.change]="r.action === 'change'" [class.skip]="r.action === 'skip'">{{ r.action | label }}</span></td>
        </ng-container>
        <ng-container matColumnDef="stage">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Stage</th>
          <td mat-cell *matCellDef="let r">{{ r.stage | label }}</td>
        </ng-container>
        <ng-container matColumnDef="current">
          <th mat-header-cell *matHeaderCellDef mat-sort-header class="num">Current</th>
          <td mat-cell *matCellDef="let r" class="num">{{ r.current | cents }}</td>
        </ng-container>
        <ng-container matColumnDef="recommended">
          <th mat-header-cell *matHeaderCellDef mat-sort-header class="num">New price</th>
          <td mat-cell *matCellDef="let r" class="num">
            @if (r.recommended !== null) {
              <strong>{{ r.recommended | cents }}</strong>
              <div class="small" [class.delta-down]="r.changeBps < 0" [class.delta-up]="r.changeBps > 0">{{ r.changeBps > 0 ? '+' : '' }}{{ r.changeBps | bps }}</div>
            } @else { <span class="muted">No change</span> }
          </td>
        </ng-container>
        <ng-container matColumnDef="floor">
          <th mat-header-cell *matHeaderCellDef mat-sort-header class="num">Lowest allowed</th>
          <td mat-cell *matCellDef="let r" class="num">{{ r.floor | cents }}</td>
        </ng-container>
        <ng-container matColumnDef="ceiling">
          <th mat-header-cell *matHeaderCellDef mat-sort-header class="num">Highest allowed</th>
          <td mat-cell *matCellDef="let r" class="num">{{ r.ceiling | cents }}</td>
        </ng-container>
        <ng-container matColumnDef="profit">
          <th mat-header-cell *matHeaderCellDef mat-sort-header class="num">Profit / unit</th>
          <td mat-cell *matCellDef="let r" class="num" [class.neg]="r.profit !== null && r.profit < 0">{{ r.profit | cents }}<div class="muted small">ROI {{ r.roi | bps }}</div></td>
        </ng-container>
        <ng-container matColumnDef="reasons">
          <th mat-header-cell *matHeaderCellDef>Why</th>
          <td mat-cell *matCellDef="let r" class="reason-cell">
            <ul class="reasons">@for (t of r.reasons; track t) { <li>{{ t }}</li> }</ul>
          </td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="cols; sticky: true"></tr>
        <tr mat-row *matRowDef="let row; columns: cols"></tr>
        <tr class="mat-row" *matNoDataRow><td class="empty" [attr.colspan]="cols.length">{{ loading() ? 'Loading…' : 'Nothing to show.' }}</td></tr>
      </table>
    </div>
    <mat-paginator [pageSizeOptions]="[25, 50, 100]" showFirstLastButtons aria-label="Recommendation pages"></mat-paginator>
  `,
})
export class RecommendationsPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly source = new MatTableDataSource<Row>([]);
  protected readonly cols = ['title', 'order', 'current', 'recommended', 'reasons', 'profit', 'floor', 'ceiling', 'stage'];
  protected readonly rows = signal<Row[]>([]);
  protected readonly filter = signal<Filter>('all');
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly emergencyStop = signal(false);

  protected readonly counts = computed(() => {
    const r = this.rows();
    return {
      total: r.length,
      change: r.filter((x) => x.action === 'change').length,
      hold: r.filter((x) => x.action === 'hold').length,
      skip: r.filter((x) => x.action === 'skip').length,
      enabled: r.filter((x) => x.enabled).length,
    };
  });

  @ViewChild(MatSort) set sort(s: MatSort) { this.source.sort = s; }
  @ViewChild(MatPaginator) set paginator(p: MatPaginator) { this.source.paginator = p; }

  async ngOnInit(): Promise<void> {
    try {
      const [overview, batches, inputs, app] = await Promise.all([
        this.data.listings(),
        this.data.batches(),
        this.data.pricingInputs(),
        this.data.loadSettings(),
      ]);
      const settings = settingsFrom(app, inputs.rules);
      this.emergencyStop.set(app?.emergency_stop ?? false);
      const now = new Date();
      const rows = overview
        .map((l) => this.toRow(l, batches, inputs, app?.emergency_stop ?? false, settings, now))
        .filter((r): r is Row => r !== null);
      this.rows.set(rows);
      this.applyFilter();
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  private toRow(
    l: ListingOverview,
    batches: Awaited<ReturnType<DataService['batches']>>,
    inputs: Awaited<ReturnType<DataService['pricingInputs']>>,
    emergencyStop: boolean,
    settings: ReturnType<typeof settingsFrom>,
    now: Date,
  ): Row | null {
    const listing = inputs.listings.get(l.id) ?? {
      id: l.id, price_cents: l.price_cents, owner_min_price_cents: null, owner_max_price_cents: null,
      repricing_enabled: l.repricing_enabled, last_price_change_at: null,
    };
    const res: PreviewResult = previewListing(
      listing,
      batches.filter((b) => b.listing_id === l.id),
      inputs.fees.get(l.id),
      inputs.market.get(l.id),
      settings,
      emergencyStop,
      now,
    );
    const d = res.decision;
    const recommended = d.action === 'change' ? d.newPriceCents : null;
    return {
      sku: l.seller_sku,
      title: l.title,
      enabled: res.repricingEnabled,
      stage: d.stage,
      action: d.action,
      current: res.currentPriceCents,
      recommended,
      changeBps: recommended !== null && res.currentPriceCents ? Math.round(((recommended - res.currentPriceCents) * 10_000) / res.currentPriceCents) : null,
      floor: d.floorCents,
      ceiling: d.ceilingCents,
      profit: d.netProfitCents,
      roi: d.roiBps,
      reasons: [...new Set(res.reasons)].map((r) => REASON_TEXT[r] ?? r),
      order: ACTION_ORDER[d.action],
    };
  }

  protected setFilter(f: Filter): void {
    this.filter.set(f);
    this.applyFilter();
  }

  private applyFilter(): void {
    const f = this.filter();
    this.source.data = f === 'all' ? this.rows() : this.rows().filter((r) => r.action === f);
  }
}
