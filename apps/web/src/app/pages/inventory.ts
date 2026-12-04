import { SelectionModel } from '@angular/cdk/collections';
import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { downloadCsv, toCsv } from '../core/csv';
import { DataService, type ListingOverview } from '../core/data.service';
import { BpsPipe, CentsPipe, LabelPipe } from '../core/format';

interface Column {
  key: keyof ListingOverview;
  label: string;
  visible: boolean;
}

@Component({
  selector: 'app-inventory',
  imports: [
    FormsModule, MatTableModule, MatSortModule, MatPaginatorModule, MatCheckboxModule, MatFormFieldModule,
    MatInputModule, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule, CentsPipe, BpsPipe, LabelPipe,
  ],
  template: `
    <header class="page-head">
      <h1>Inventory</h1>
      <p class="muted">Profit and ROI are estimates at the current price, using the highest landed cost among remaining batches.</p>
    </header>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <div class="table-tools">
      <mat-form-field appearance="outline" class="search">
        <mat-label>Search SKU, ASIN or title</mat-label>
        <input matInput [(ngModel)]="query" (ngModelChange)="applyFilter()" maxlength="100" />
        <mat-icon matSuffix>search</mat-icon>
      </mat-form-field>
      <span class="spacer"></span>
      @if (selection.hasValue()) { <span class="muted small">{{ selection.selected.length }} selected</span> }
      <button mat-stroked-button [matMenuTriggerFor]="cols"><mat-icon>view_column</mat-icon> Columns</button>
      <mat-menu #cols="matMenu">
        @for (c of columns(); track c.key) {
          <button mat-menu-item (click)="$event.stopPropagation(); toggle(c)">
            <mat-checkbox [checked]="c.visible" (click)="$event.preventDefault()">{{ c.label }}</mat-checkbox>
          </button>
        }
      </mat-menu>
      <button mat-stroked-button (click)="exportCsv()"><mat-icon>download</mat-icon> CSV</button>
    </div>

    <div class="table-wrap" tabindex="0" role="region" aria-label="Inventory table, scrolls">
      <table mat-table [dataSource]="source" matSort class="data-table" aria-label="Inventory listings">
        <ng-container matColumnDef="select">
          <th mat-header-cell *matHeaderCellDef>
            <mat-checkbox (change)="$event ? toggleAll() : null" [checked]="allSelected()" [indeterminate]="selection.hasValue() && !allSelected()" aria-label="Select all"></mat-checkbox>
          </th>
          <td mat-cell *matCellDef="let r">
            <mat-checkbox (click)="$event.stopPropagation()" (change)="$event ? selection.toggle(r) : null" [checked]="selection.isSelected(r)" [aria-label]="'Select ' + r.seller_sku"></mat-checkbox>
          </td>
        </ng-container>
        <ng-container matColumnDef="seller_sku">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>SKU</th>
          <td mat-cell *matCellDef="let r">
            {{ r.seller_sku }}
            @if (r.needs_review_reason) { <mat-icon class="inline warn-icon" aria-hidden="true" [matTooltip]="r.needs_review_reason">error</mat-icon><span class="sr-only">Needs review: {{ r.needs_review_reason }}</span> }
          </td>
        </ng-container>
        <ng-container matColumnDef="title">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Title</th>
          <td mat-cell *matCellDef="let r" class="title-cell">{{ r.title }}<div class="muted small">{{ r.asin }} · {{ r.condition | label }}</div></td>
        </ng-container>
        <ng-container matColumnDef="available">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Units</th>
          <td mat-cell *matCellDef="let r">{{ r.available }}</td>
        </ng-container>
        <ng-container matColumnDef="price_cents">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Price</th>
          <td mat-cell *matCellDef="let r">{{ r.price_cents | cents }}</td>
        </ng-container>
        <ng-container matColumnDef="featured_offer_price_cents">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Featured offer</th>
          <td mat-cell *matCellDef="let r">{{ r.featured_offer_price_cents | cents }}</td>
        </ng-container>
        <ng-container matColumnDef="max_landed_unit_cost_cents">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Landed cost</th>
          <td mat-cell *matCellDef="let r">{{ r.all_costs_verified ? (r.max_landed_unit_cost_cents | cents) : 'Missing cost' }}</td>
        </ng-container>
        <ng-container matColumnDef="total_fees_cents">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Est. fees</th>
          <td mat-cell *matCellDef="let r">{{ r.total_fees_cents | cents }}</td>
        </ng-container>
        <ng-container matColumnDef="est_profit_cents">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Est. profit</th>
          <td mat-cell *matCellDef="let r" [class.neg]="r.est_profit_cents < 0">{{ r.est_profit_cents | cents }}</td>
        </ng-container>
        <ng-container matColumnDef="est_roi_bps">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Est. ROI</th>
          <td mat-cell *matCellDef="let r" [class.neg]="r.est_roi_bps < 0">{{ r.est_roi_bps | bps }}</td>
        </ng-container>
        <ng-container matColumnDef="oldest_batch_age_days">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Age (days)</th>
          <td mat-cell *matCellDef="let r">{{ r.oldest_batch_age_days ?? '—' }}</td>
        </ng-container>
        <ng-container matColumnDef="days_since_last_sale">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Since last sale</th>
          <td mat-cell *matCellDef="let r">{{ r.days_since_last_sale === null ? 'Never' : r.days_since_last_sale + ' d' }}</td>
        </ng-container>
        <ng-container matColumnDef="units_30d">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Sold 30d</th>
          <td mat-cell *matCellDef="let r">{{ r.units_30d }}</td>
        </ng-container>
        <ng-container matColumnDef="competitor_count">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>Sellers</th>
          <td mat-cell *matCellDef="let r">{{ r.competitor_count ?? '—' }}</td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="displayed(); sticky: true"></tr>
        <tr mat-row *matRowDef="let row; columns: displayed()"></tr>
        <tr class="mat-row" *matNoDataRow><td class="mat-cell empty" [attr.colspan]="displayed().length">No listings match.</td></tr>
      </table>
    </div>
    <mat-paginator [pageSizeOptions]="[25, 50, 100]" showFirstLastButtons aria-label="Choose page"></mat-paginator>
  `,
})
export class InventoryPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly source = new MatTableDataSource<ListingOverview>([]);
  protected readonly selection = new SelectionModel<ListingOverview>(true, []);
  protected readonly error = signal<string | null>(null);
  protected query = '';

  protected readonly columns = signal<Column[]>([
    { key: 'seller_sku', label: 'SKU', visible: true },
    { key: 'title', label: 'Title', visible: true },
    { key: 'available', label: 'Units', visible: true },
    { key: 'price_cents', label: 'Price', visible: true },
    { key: 'featured_offer_price_cents', label: 'Featured offer', visible: true },
    { key: 'max_landed_unit_cost_cents', label: 'Landed cost', visible: true },
    { key: 'total_fees_cents', label: 'Est. fees', visible: false },
    { key: 'est_profit_cents', label: 'Est. profit', visible: true },
    { key: 'est_roi_bps', label: 'Est. ROI', visible: true },
    { key: 'oldest_batch_age_days', label: 'Age (days)', visible: true },
    { key: 'days_since_last_sale', label: 'Since last sale', visible: true },
    { key: 'units_30d', label: 'Sold 30d', visible: false },
    { key: 'competitor_count', label: 'Sellers', visible: false },
  ]);
  protected readonly displayed = computed(() => ['select', ...this.columns().filter((c) => c.visible).map((c) => c.key)]);

  @ViewChild(MatSort) set sort(s: MatSort) { this.source.sort = s; }
  @ViewChild(MatPaginator) set paginator(p: MatPaginator) { this.source.paginator = p; }

  constructor() {
    this.source.filterPredicate = (r, q) =>
      `${r.seller_sku} ${r.asin} ${r.title} ${r.brand ?? ''} ${r.category ?? ''}`.toLowerCase().includes(q);
  }

  async ngOnInit(): Promise<void> {
    try {
      this.source.data = await this.data.listings();
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  protected applyFilter(): void {
    this.source.filter = this.query.trim().toLowerCase();
    this.source.paginator?.firstPage();
  }

  protected toggle(c: Column): void {
    this.columns.update((cols) => cols.map((x) => (x.key === c.key ? { ...x, visible: !x.visible } : x)));
  }

  protected allSelected(): boolean {
    const rows = this.source.filteredData;
    return rows.length > 0 && rows.every((r) => this.selection.isSelected(r));
  }

  protected toggleAll(): void {
    if (this.allSelected()) this.selection.clear();
    else this.selection.select(...this.source.filteredData);
  }

  protected exportCsv(): void {
    const rows = this.selection.hasValue() ? this.selection.selected : this.source.filteredData;
    const cols = this.columns().filter((c) => c.visible);
    const csv = toCsv(
      cols.map((c) => c.label),
      rows.map((r) => cols.map((c) => {
        const v = r[c.key];
        return typeof v === 'number' && String(c.key).endsWith('_cents') ? (v / 100).toFixed(2) : (v as string | number | null);
      })),
    );
    downloadCsv(`inventory-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }
}
