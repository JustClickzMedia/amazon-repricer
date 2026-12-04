import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { NavItem } from '../core/nav';

/** Screens not built yet say plainly which phase delivers them (spec: distinguish built from proposed). */
@Component({
  selector: 'app-placeholder',
  imports: [MatIconModule],
  template: `
    @if (item(); as i) {
      <header class="page-head">
        <h1>{{ i.label }}</h1>
        <p class="muted">{{ i.summary }}</p>
      </header>
      <div class="empty-state">
        <mat-icon>{{ i.icon }}</mat-icon>
        <p><strong>Not built yet.</strong> This screen arrives in Phase {{ i.phase }}.</p>
        <p class="muted">See DEVELOPMENT_PLAN.md for what it will do.</p>
      </div>
    }
  `,
})
export class PlaceholderPage {
  readonly item = input<NavItem>();
}
