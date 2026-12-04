import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { DataService, type ListingOverview } from '../core/data.service';
import { CentsPipe } from '../core/format';

interface AgeBand {
  label: string;
  min: number;
  max: number | null;
  units: number;
  capital: number;
}

@Component({
  selector: 'app-dashboard',
  imports: [CentsPipe, MatIconModule, RouterLink],
  template: `
    <header class="page-head">
      <h1>Dashboard</h1>
      <p class="muted">Estimated figures from simulated data. Realized profit appears once Amazon sync is live.</p>
    </header>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <section class="tiles" aria-label="Inventory and capital summary">
      <article class="tile"><h2 class="tile-label">Active SKUs</h2><p class="tile-value">{{ m().skus }}</p></article>
      <article class="tile"><h2 class="tile-label">Available units</h2><p class="tile-value">{{ m().units }}</p></article>
      <article class="tile"><h2 class="tile-label">Capital invested</h2><p class="tile-value">{{ m().capital | cents }}</p></article>
      <article class="tile"><h2 class="tile-label">Est. inventory value</h2><p class="tile-value">{{ m().value | cents }}</p></article>
      <article class="tile"><h2 class="tile-label">Est. potential profit</h2><p class="tile-value">{{ m().profit | cents }}</p></article>
      <article class="tile warn">
        <div class="tile-head"><h2 class="tile-label">Below break-even</h2><mat-icon aria-hidden="true">warning</mat-icon></div>
        <p class="tile-value">{{ m().belowBreakEven }}</p>
      </article>
      <a class="tile warn" routerLink="/inventory">
        <div class="tile-head"><h2 class="tile-label">Missing costs</h2><mat-icon aria-hidden="true">help</mat-icon></div>
        <p class="tile-value">{{ m().missingCost }}</p>
      </a>
      <a class="tile accent" routerLink="/removal-review">
        <div class="tile-head"><h2 class="tile-label">Removal reviews waiting</h2><mat-icon aria-hidden="true">arrow_forward</mat-icon></div>
        <p class="tile-value">{{ pendingRemovals() }}</p>
      </a>
    </section>

    <section class="panel" aria-labelledby="age-heading">
      <div class="panel-head">
        <h2 id="age-heading">Inventory by age</h2>
        <span class="muted small">{{ m().units }} units · {{ m().capital | cents }}</span>
      </div>
      <div class="table-scroll">
        <table class="bars">
          <caption class="sr-only">Units and capital tied up by days since the stock became available</caption>
          <thead>
            <tr><th scope="col">Age</th><th scope="col" class="bar-cell">Share</th><th scope="col" class="num">Units</th><th scope="col" class="num">Cost</th></tr>
          </thead>
          <tbody>
            @for (b of bands(); track b.label) {
              <tr>
                <th scope="row">{{ b.label }}</th>
                <td class="bar-cell"><span class="bar-track" aria-hidden="true"><span class="bar-fill" [style.width.%]="b.capital / maxCapital() * 100"></span></span><span class="sr-only">{{ share(b.capital) }}% of capital</span></td>
                <td class="num">{{ b.units }}</td>
                <td class="num">{{ b.capital | cents }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class DashboardPage implements OnInit {
  private readonly data = inject(DataService);
  protected readonly rows = signal<ListingOverview[]>([]);
  protected readonly pendingRemovals = signal(0);
  protected readonly error = signal<string | null>(null);

  protected readonly m = computed(() => {
    const rows = this.rows();
    let units = 0, capital = 0, value = 0, profit = 0, belowBreakEven = 0, missingCost = 0;
    for (const r of rows) {
      units += r.available;
      capital += r.capital_tied_cents ?? 0;
      value += (r.price_cents ?? 0) * r.available;
      if (r.est_profit_cents !== null) {
        profit += r.est_profit_cents * r.available;
        if (r.est_profit_cents < 0) belowBreakEven++;
      }
      if (!r.all_costs_verified) missingCost++;
    }
    return { skus: rows.filter((r) => r.available > 0).length, units, capital, value, profit, belowBreakEven, missingCost };
  });

  protected readonly bands = computed<AgeBand[]>(() => {
    const bands: AgeBand[] = [
      { label: '0–30 days', min: 0, max: 30, units: 0, capital: 0 },
      { label: '31–60 days', min: 31, max: 60, units: 0, capital: 0 },
      { label: '61–90 days', min: 61, max: 90, units: 0, capital: 0 },
      { label: '91–120 days', min: 91, max: 120, units: 0, capital: 0 },
      { label: '121–180 days', min: 121, max: 180, units: 0, capital: 0 },
      { label: 'Over 180 days', min: 181, max: null, units: 0, capital: 0 },
    ];
    for (const r of this.rows()) {
      const age = r.oldest_batch_age_days ?? r.listing_age_days ?? 0;
      const band = bands.find((b) => age >= b.min && (b.max === null || age <= b.max));
      if (band) {
        band.units += r.available;
        band.capital += r.capital_tied_cents ?? 0;
      }
    }
    return bands;
  });
  protected readonly maxCapital = computed(() => Math.max(1, ...this.bands().map((b) => b.capital)));

  protected share(capital: number): number {
    const total = this.m().capital;
    return total > 0 ? Math.round((capital / total) * 100) : 0;
  }

  async ngOnInit(): Promise<void> {
    try {
      const [rows, pending] = await Promise.all([this.data.listings(), this.data.removalCandidates('pending')]);
      this.rows.set(rows);
      this.pendingRemovals.set(pending.length);
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
}
