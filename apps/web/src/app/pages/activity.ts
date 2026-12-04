import { Component, OnInit, inject, signal } from '@angular/core';
import { MatTableModule } from '@angular/material/table';
import { DataService, type AuditEntry } from '../core/data.service';
import { LabelPipe } from '../core/format';

@Component({
  selector: 'app-activity',
  imports: [MatTableModule, LabelPipe],
  template: `
    <header class="page-head">
      <h1>Activity Log</h1>
      <p class="muted">Every change to listings, batches, settings and decisions. The log can't be edited or deleted.</p>
    </header>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <div class="table-wrap" tabindex="0" role="region" aria-label="Activity table, scrolls">
      <table mat-table [dataSource]="rows()" class="data-table" aria-label="Activity log">
        <ng-container matColumnDef="when"><th mat-header-cell *matHeaderCellDef>When</th><td mat-cell *matCellDef="let r">{{ r.created_at.slice(0, 19).replace('T', ' ') }} UTC</td></ng-container>
        <ng-container matColumnDef="who"><th mat-header-cell *matHeaderCellDef>Who</th><td mat-cell *matCellDef="let r">{{ r.actor_type | label }}</td></ng-container>
        <ng-container matColumnDef="what"><th mat-header-cell *matHeaderCellDef>What</th><td mat-cell *matCellDef="let r">{{ r.action | label }} · {{ r.entity | label }}</td></ng-container>
        <ng-container matColumnDef="id"><th mat-header-cell *matHeaderCellDef>Record</th><td mat-cell *matCellDef="let r" class="muted small">{{ r.entity_id }}</td></ng-container>
        <tr mat-header-row *matHeaderRowDef="cols; sticky: true"></tr>
        <tr mat-row *matRowDef="let row; columns: cols"></tr>
      </table>
    </div>
  `,
})
export class ActivityPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly rows = signal<AuditEntry[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly cols = ['when', 'who', 'what', 'id'];

  async ngOnInit(): Promise<void> {
    try {
      this.rows.set(await this.data.auditLog());
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
