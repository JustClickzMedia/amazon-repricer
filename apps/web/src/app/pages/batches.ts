import { Component, OnInit, ViewChild, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { DataService } from '../core/data.service';
import { CentsPipe, LabelPipe } from '../core/format';

interface BatchRow {
  sku: string;
  title: string;
  supplier: string;
  source: string;
  acquired_on: string;
  age: number;
  purchased: number;
  remaining: number;
  landed: number;
  verified: boolean;
  protection_expires_on: string | null;
  protectedNow: boolean;
  notes: string | null;
}

@Component({
  selector: 'app-batches',
  imports: [MatButtonModule, RouterLink, MatTableModule, MatSortModule, MatPaginatorModule, MatIconModule, CentsPipe, LabelPipe],
  template: `
    <header class="page-head">
      <h1>Inventory Batches</h1>
      <p class="muted">Each purchase lot keeps its own landed cost and protection date. A listing's floor follows its most expensive remaining batch.</p>
    </header>
    <div class="page-actions">
      <a mat-flat-button routerLink="/batches/import"><mat-icon aria-hidden="true">upload_file</mat-icon> Import costs</a>
    </div>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <div class="table-wrap" tabindex="0" role="region" aria-label="Batches table, scrolls">
      <table mat-table [dataSource]="source" matSort class="data-table" aria-label="Inventory batches">
        <ng-container matColumnDef="sku"><th mat-header-cell *matHeaderCellDef mat-sort-header>SKU</th><td mat-cell *matCellDef="let r">{{ r.sku }}</td></ng-container>
        <ng-container matColumnDef="title"><th mat-header-cell *matHeaderCellDef mat-sort-header>Title</th><td mat-cell *matCellDef="let r" class="title-cell">{{ r.title }}@if (r.notes) {<div class="muted small">{{ r.notes }}</div>}</td></ng-container>
        <ng-container matColumnDef="supplier"><th mat-header-cell *matHeaderCellDef mat-sort-header>Supplier</th><td mat-cell *matCellDef="let r">{{ r.supplier }}</td></ng-container>
        <ng-container matColumnDef="acquired_on"><th mat-header-cell *matHeaderCellDef mat-sort-header>Bought</th><td mat-cell *matCellDef="let r">{{ r.acquired_on }}</td></ng-container>
        <ng-container matColumnDef="age"><th mat-header-cell *matHeaderCellDef mat-sort-header>Age (d)</th><td mat-cell *matCellDef="let r">{{ r.age }}</td></ng-container>
        <ng-container matColumnDef="remaining"><th mat-header-cell *matHeaderCellDef mat-sort-header>Remaining</th><td mat-cell *matCellDef="let r">{{ r.remaining }} / {{ r.purchased }}</td></ng-container>
        <ng-container matColumnDef="landed"><th mat-header-cell *matHeaderCellDef mat-sort-header>Landed / unit</th><td mat-cell *matCellDef="let r">{{ r.verified ? (r.landed | cents) : 'Missing' }}</td></ng-container>
        <ng-container matColumnDef="protection"><th mat-header-cell *matHeaderCellDef mat-sort-header="protection_expires_on">Protection</th>
          <td mat-cell *matCellDef="let r">@if (r.protectedNow) {<span class="pill ok">Until {{ r.protection_expires_on }}</span>} @else {<span class="pill">Ended</span>}</td></ng-container>
        <ng-container matColumnDef="source"><th mat-header-cell *matHeaderCellDef mat-sort-header>Source</th><td mat-cell *matCellDef="let r">{{ r.source | label }}</td></ng-container>
        <tr mat-header-row *matHeaderRowDef="cols; sticky: true"></tr>
        <tr mat-row *matRowDef="let row; columns: cols"></tr>
      </table>
    </div>
    <mat-paginator [pageSizeOptions]="[25, 50, 100]" showFirstLastButtons></mat-paginator>
  `,
})
export class BatchesPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly source = new MatTableDataSource<BatchRow>([]);
  protected readonly cols = ['sku', 'title', 'supplier', 'acquired_on', 'age', 'remaining', 'landed', 'protection', 'source'];
  protected readonly error = signal<string | null>(null);

  @ViewChild(MatSort) set sort(s: MatSort) { this.source.sort = s; }
  @ViewChild(MatPaginator) set paginator(p: MatPaginator) { this.source.paginator = p; }

  async ngOnInit(): Promise<void> {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const rows = await this.data.batches();
      this.source.data = rows.map((b) => ({
        sku: b.listing?.seller_sku ?? '',
        title: b.listing?.product?.title ?? '',
        supplier: b.supplier?.name ?? '—',
        source: b.source,
        acquired_on: b.acquired_on,
        age: Math.max(0, Math.round((Date.parse(today) - Date.parse(b.available_on ?? b.acquired_on)) / 86_400_000)),
        purchased: b.quantity_purchased,
        remaining: b.quantity_remaining,
        landed: b.landed_unit_cost_cents,
        verified: b.cost_verified,
        protection_expires_on: b.protection_expires_on,
        protectedNow: !!b.protection_expires_on && b.protection_expires_on > today,
        notes: b.notes,
      }));
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
