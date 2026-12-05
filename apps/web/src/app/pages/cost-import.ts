import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import {
  IMPORT_FIELDS,
  assertTextFile,
  guessColumns,
  missingRequired,
  parseCsv,
  validateCostRows,
  type ColumnMap,
  type CostImportRow,
  type ImportField,
  type ParsedCsv,
  type RowError,
} from '@repricer/core';
import { ConfirmDialog, type ConfirmData, type ConfirmResult } from '../core/confirm-dialog';
import { DataService, type CostImport } from '../core/data.service';
import { CentsPipe } from '../core/format';

const SAMPLE = [
  'SKU,Quantity,Cost per unit,Sales tax,Shipping,Prep,Purchase date,Supplier,Units still in stock,Notes',
  'SIM-0010,2,7.50,0.45,1.00,0.50,11/19/2026,Library sale,1,Example row',
].join('\r\n');

/**
 * Cost import (Phase 2). The file is read and checked in the browser (nothing
 * is uploaded or stored); only validated rows are sent, in one call, to
 * import_cost_batches, which re-checks them and computes landed cost itself.
 */
@Component({
  selector: 'app-cost-import',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatSelectModule, RouterLink, CentsPipe],
  template: `
    <header class="page-head">
      <h1>Import costs</h1>
      <p class="muted">Add what you paid for your inventory from a CSV file: an InventoryLab export, or any spreadsheet saved as CSV. Items without a cost are never repriced.</p>
    </header>
    <p><a routerLink="/batches">Back to Inventory Batches</a></p>

    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (done()) {
      <p class="ok-banner" role="status">
        Imported {{ done()!.inserted + done()!.filled }} rows: {{ done()!.inserted }} new batches, {{ done()!.filled }} missing costs filled.
      </p>
    }

    <section class="panel" aria-labelledby="step1">
      <h2 id="step1">1. Choose a file</h2>
      <p class="muted small">CSV only, up to 5 MB and 5,000 rows. The file stays on your computer; only the checked rows are saved.
        <a href="" (click)="downloadSample($event)">Download a sample file</a>.</p>
      <label class="file-label" for="cost-file">CSV file</label>
      <input id="cost-file" type="file" accept=".csv,text/csv" (change)="onFile($event)" />
      @if (fileName()) { <p class="small">{{ fileName() }}: {{ parsed()?.rows?.length ?? 0 }} rows</p> }
    </section>

    @if (parsed(); as p) {
      <section class="panel" aria-labelledby="step2">
        <h2 id="step2">2. Match the columns</h2>
        <p class="muted small">We guessed from the column names. Fix any that are wrong. Give either a cost per unit or a total cost.</p>
        <div class="map-grid">
          @for (f of fields; track f.field) {
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ f.label }}{{ f.required ? ' (required)' : '' }}</mat-label>
              <mat-select [value]="map()[f.field] ?? -1" (selectionChange)="setColumn(f.field, $event.value)">
                <mat-option [value]="-1">Not in file</mat-option>
                @for (h of p.headers; track $index) { <mat-option [value]="$index">{{ h || 'Column ' + ($index + 1) }}</mat-option> }
              </mat-select>
            </mat-form-field>
          }
        </div>
        @if (missing().length) { <p class="error" role="alert">Choose a column for: {{ missing().join(', ') }}</p> }
      </section>
    }

    @if (checked(); as c) {
      <section class="panel" aria-labelledby="step3">
        <h2 id="step3">3. Check and import</h2>
        <section class="tiles" aria-label="Import summary">
          <article class="tile accent"><h3 class="tile-label">Ready to import</h3><p class="tile-value">{{ c.ready.length }}</p></article>
          <article class="tile" [class.warn]="c.errors.length > 0"><h3 class="tile-label">Rows with problems</h3><p class="tile-value">{{ c.errors.length }}</p></article>
          <article class="tile"><h3 class="tile-label">Units</h3><p class="tile-value">{{ c.units }}</p></article>
          <article class="tile"><h3 class="tile-label">Total cost</h3><p class="tile-value">{{ c.totalCents | cents }}</p></article>
        </section>

        @if (c.errors.length) {
          <h3>Rows that will be skipped</h3>
          <div class="table-wrap short" tabindex="0" role="region" aria-label="Rows with problems, scrolls">
            <table class="data-table plain" aria-label="Rows with problems">
              <thead><tr><th scope="col" class="num">Line</th><th scope="col">SKU</th><th scope="col">Problem</th></tr></thead>
              <tbody>
                @for (e of c.errors.slice(0, 200); track e.line) { <tr><td class="num">{{ e.line }}</td><td>{{ e.sku || '(empty)' }}</td><td>{{ e.message }}</td></tr> }
              </tbody>
            </table>
          </div>
          @if (c.errors.length > 200) { <p class="muted small">Showing the first 200 of {{ c.errors.length }}.</p> }
        }

        @if (c.ready.length) {
          <h3>Rows to import</h3>
          <div class="table-wrap short" tabindex="0" role="region" aria-label="Rows to import, scrolls">
            <table class="data-table plain" aria-label="Rows to import">
              <thead><tr>
                <th scope="col" class="num">Line</th><th scope="col">SKU</th><th scope="col" class="num">Bought</th><th scope="col" class="num">In stock</th>
                <th scope="col" class="num">Total cost</th><th scope="col" class="num">Landed / unit</th><th scope="col">Date</th><th scope="col">Supplier</th>
              </tr></thead>
              <tbody>
                @for (r of c.ready.slice(0, 200); track r.line) {
                  <tr>
                    <td class="num">{{ r.line }}</td><td>{{ r.sku }}</td><td class="num">{{ r.quantity }}</td><td class="num">{{ r.remaining }}</td>
                    <td class="num">{{ total(r) | cents }}</td><td class="num"><strong>{{ r.landedUnitCostCents | cents }}</strong></td>
                    <td>{{ r.purchaseDate }}</td><td>{{ r.supplier }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (c.ready.length > 200) { <p class="muted small">Showing the first 200 of {{ c.ready.length }}.</p> }
        }

        <div class="actions">
          <button mat-flat-button type="button" (click)="runImport()" [disabled]="busy() || c.ready.length === 0">
            Import {{ c.ready.length }} {{ c.ready.length === 1 ? 'row' : 'rows' }}
          </button>
        </div>
      </section>
    }

    <section class="panel" aria-labelledby="recent">
      <h2 id="recent">Recent imports</h2>
      @if (imports().length === 0) { <p class="muted">No imports yet.</p> } @else {
        <div class="table-wrap short" tabindex="0" role="region" aria-label="Recent imports, scrolls">
          <table class="data-table plain" aria-label="Recent imports">
            <thead><tr><th scope="col">File</th><th scope="col">When</th><th scope="col" class="num">New</th><th scope="col" class="num">Filled</th><th scope="col">Status</th></tr></thead>
            <tbody>
              @for (i of imports(); track i.id) {
                <tr>
                  <td>{{ i.file_name }}</td><td>{{ when(i.created_at) }}</td><td class="num">{{ i.inserted_count }}</td><td class="num">{{ i.filled_count }}</td>
                  <td>
                    @if (i.undone_at) { <span class="muted">Undone</span> } @else {
                      <button mat-stroked-button type="button" (click)="undo(i)" [disabled]="busy()" [attr.aria-label]="'Undo import of ' + i.file_name">Undo</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
})
export class CostImportPage implements OnInit {
  private readonly data = inject(DataService);
  private readonly dialog = inject(MatDialog);

  protected readonly fields = IMPORT_FIELDS;
  protected readonly fileName = signal<string | null>(null);
  protected readonly parsed = signal<ParsedCsv | null>(null);
  protected readonly map = signal<ColumnMap>({});
  protected readonly skus = signal<Set<string>>(new Set());
  protected readonly imports = signal<CostImport[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly done = signal<{ inserted: number; filled: number } | null>(null);

  protected readonly missing = computed(() => (this.parsed() ? missingRequired(this.map()) : []));

  protected readonly checked = computed(() => {
    const p = this.parsed();
    if (!p || this.missing().length) return null;
    const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local date
    const v = validateCostRows(p, this.map(), today);
    const known = this.skus();
    const errors: RowError[] = [...v.errors];
    const ready: CostImportRow[] = [];
    for (const r of v.rows) {
      if (known.has(r.sku)) ready.push(r);
      else errors.push({ line: r.line, sku: r.sku, message: 'SKU not found in your listings' });
    }
    errors.sort((a, b) => a.line - b.line);
    return {
      ready,
      errors,
      units: ready.reduce((n, r) => n + r.quantity, 0),
      totalCents: ready.reduce((n, r) => n + this.total(r), 0),
    };
  });

  async ngOnInit(): Promise<void> {
    try {
      const [skus, imports] = await Promise.all([this.data.skus(), this.data.costImports(), this.data.loadSettings()]);
      this.skus.set(skus);
      this.imports.set(imports);
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  protected total(r: CostImportRow): number {
    return r.purchaseTotalCents + r.salesTaxCents + r.shippingCents + r.prepCents + r.labelingCents + r.inboundFreightCents + r.otherCents - r.discountsCents;
  }

  protected when(iso: string): string {
    return new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  }

  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.error.set(null);
    this.done.set(null);
    this.parsed.set(null);
    this.fileName.set(null);
    if (!file) return;
    try {
      if (!/\.csv$/i.test(file.name)) throw new Error('Choose a .csv file. In Excel or Google Sheets, use File → Save as / Download → CSV.');
      const text = assertTextFile(new Uint8Array(await file.arrayBuffer()));
      const p = parseCsv(text);
      this.fileName.set(file.name.slice(0, 200));
      this.parsed.set(p);
      this.map.set(guessColumns(p.headers));
    } catch (e) {
      this.error.set((e as Error).message);
      input.value = '';
    }
  }

  protected setColumn(field: ImportField, index: number): void {
    const next = { ...this.map() };
    if (index < 0) delete next[field];
    else next[field] = index;
    this.map.set(next);
  }

  protected async runImport(): Promise<void> {
    const c = this.checked();
    const orgId = this.data.settings()?.org_id;
    if (!c || c.ready.length === 0 || !orgId) return;
    const lines = [
      `${c.ready.length} rows, ${c.units} units, total cost $${(c.totalCents / 100).toFixed(2)}.`,
      'Items that already have stock with no cost get that cost filled in; everything else becomes a new purchase batch.',
    ];
    if (c.errors.length) lines.push(`${c.errors.length} rows with problems will be skipped.`);
    lines.push('You can undo this import afterwards.');
    const ok = await this.confirm({ title: 'Import these costs?', lines, confirmLabel: 'Import' });
    if (!ok) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.data.importCosts(orgId, this.fileName() ?? 'import.csv', c.ready);
      this.done.set({ inserted: res.inserted, filled: res.filled });
      this.parsed.set(null);
      this.fileName.set(null);
      this.imports.set(await this.data.costImports());
    } catch (e) {
      this.error.set(`Nothing was imported. ${(e as Error).message}`);
    } finally {
      this.busy.set(false);
    }
  }

  protected async undo(i: CostImport): Promise<void> {
    const ok = await this.confirm({
      title: `Undo import of ${i.file_name}?`,
      lines: [
        `${i.inserted_count} batches added by this import will be deleted.`,
        `${i.filled_count} costs it filled in will go back to missing (those items stop being repriced until a cost is added).`,
      ],
      confirmLabel: 'Undo import',
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.data.undoCostImport(i.id);
      this.done.set(null);
      this.imports.set(await this.data.costImports());
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected downloadSample(event: Event): void {
    event.preventDefault();
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cost-import-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private async confirm(data: ConfirmData): Promise<boolean> {
    const ref = this.dialog.open<ConfirmDialog, ConfirmData, ConfirmResult>(ConfirmDialog, { data, autoFocus: 'first-tabbable' });
    const res = await new Promise<ConfirmResult>((resolve) => ref.afterClosed().subscribe(resolve));
    return !!res?.confirmed;
  }
}
