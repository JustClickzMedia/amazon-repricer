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
    <section class="tiles">
      <div class="tile"><span class="tile-label">Active SKUs</span><span class="tile-value">{{ m().skus }}</span></div>
      <div class="tile"><span class="tile-label">Available units</span><span class="tile-value">{{ m().units }}</span></div>
      <div class="tile"><span class="tile-label">Capital invested</span><span class="tile-value">{{ m().capital | cents }}</span></div>
      <div class="tile"><span class="tile-label">Est. inventory value</span><span class="tile-value">{{ m().value | cents }}</span></div>
      <div class="tile"><span class="tile-label">Est. potential profit</span><span class="tile-value">{{ m().profit | cents }}</span></div>
      <div class="tile warn"><span class="tile-label">Below break-even</span><span class="tile-value">{{ m().belowBreakEven }}</span></div>
      <a class="tile warn" routerLink="/inventory"><span class="tile-label">Missing costs</span><span class="tile-value">{{ m().missingCost }}</span></a>
      <a class="tile accent" routerLink="/removal-review"><span class="tile-label">Removal reviews waiting</span><span class="tile-value">{{ pendingRemovals() }}</span></a>
    </section>

    <section class="panel">
      <h2>Inventory by age</h2>
      <p class="muted small">Units and capital tied up, by days since the stock became available.</p>
      <table class="bars">
        <caption class="sr-only">Units and capital tied up by inventory age</caption>
        <thead><tr><th scope="col">Age</th><th scope="col" class="bar-cell"><span class="sr-only">Share of capital</span></th><th scope="col">Units</th><th scope="col">Capital</th></tr></thead>
        <tbody>
          @for (b of bands(); track b.label) {
            <tr>
              <th scope="row">{{ b.label }}</th>
              <td class="bar-cell" aria-hidden="true"><span class="bar-track"><span class="bar-fill" [style.width.%]="b.capital / maxCapital() * 100"></span></span></td>
              <td>{{ b.units }}</td>
              <td>{{ b.capital | cents }}</td>
            </tr>
          }
        </tbody>
      </table>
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
