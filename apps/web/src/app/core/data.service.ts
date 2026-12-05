import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface ListingOverview {
  id: string;
  org_id: string;
  seller_sku: string;
  asin: string;
  title: string;
  brand: string | null;
  category: string | null;
  condition: string;
  fulfillment: string;
  price_cents: number | null;
  repricing_enabled: boolean;
  execution_mode: string;
  needs_review_reason: string | null;
  listing_age_days: number | null;
  last_sale_at: string | null;
  days_since_last_sale: number | null;
  available: number;
  reserved: number;
  inbound: number;
  featured_offer_price_cents: number | null;
  lowest_price_cents: number | null;
  competitor_count: number | null;
  we_hold_featured_offer: boolean | null;
  total_fees_cents: number | null;
  remaining_units: number | null;
  capital_tied_cents: number | null;
  avg_landed_unit_cost_cents: number | null;
  max_landed_unit_cost_cents: number | null;
  all_costs_verified: boolean | null;
  oldest_batch_age_days: number | null;
  newest_batch_age_days: number | null;
  batch_count: number;
  units_7d: number;
  units_30d: number;
  units_60d: number;
  units_90d: number;
  est_profit_cents: number | null;
  est_roi_bps: number | null;
}

export interface InventoryBatch {
  id: string;
  listing_id: string;
  source: string;
  acquired_on: string;
  available_on: string | null;
  quantity_purchased: number;
  quantity_remaining: number;
  landed_unit_cost_cents: number;
  cost_verified: boolean;
  protection_expires_on: string | null;
  notes: string | null;
  supplier: { name: string } | null;
}

export type RemovalType = 'dispose' | 'return_to_owner';

export interface RemovalCandidate {
  id: string;
  listing_id: string;
  detected_at: string;
  days_without_sale: number;
  available_units: number;
  removal_type: RemovalType;
  quantity: number;
  est_dispose_fee_cents: number | null;
  est_return_fee_cents: number | null;
  est_clearance_recovery_cents: number | null;
  capital_tied_cents: number | null;
  monthly_storage_cents: number | null;
  reason: string;
  status: string;
  decided_at: string | null;
  deny_reason: string | null;
  snoozed_until: string | null;
}

export interface AppSettings {
  org_id: string;
  operating_mode: 'monitoring' | 'approval' | 'autonomous';
  emergency_stop: boolean;
  protection_days: number;
  max_loss_bps: number;
  max_cut_per_review_bps: number;
  price_change_cooldown_minutes: number;
  removal_no_sale_window_days: number;
  removal_deny_snooze_days: number;
  removal_include_protected: boolean;
  removal_default_type: RemovalType;
  safety_buffer_bps?: number;
}

export type { FeeEstimateRow as FeeEstimate, PricingSnapshotRow as PricingSnapshot, ListingPricingRow, LifecycleRuleRow } from '@repricer/core';
import type { CostImportRow } from '@repricer/core';
import type { FeeEstimateRow as FeeEstimate, PricingSnapshotRow as PricingSnapshot, ListingPricingRow, LifecycleRuleRow } from '@repricer/core';

export interface CostImport {
  id: string;
  file_name: string;
  inserted_count: number;
  filled_count: number;
  created_at: string;
  undone_at: string | null;
}

export interface AuditEntry {
  id: number;
  actor_type: string;
  action: string;
  entity: string;
  entity_id: string | null;
  reason: string | null;
  created_at: string;
}

/** Thin data-access layer. Writes go straight to tables; RLS and DB triggers enforce the rules. */
@Injectable({ providedIn: 'root' })
export class DataService {
  private readonly db = inject(SupabaseService).client;
  readonly settings = signal<AppSettings | null>(null);

  private fail(context: string, error: { message: string } | null): never {
    console.error(context, error);
    throw new Error(`Could not ${context}. Please try again.`);
  }

  async listings(): Promise<ListingOverview[]> {
    const { data, error } = await this.db.from('listing_overview').select('*').order('seller_sku');
    if (error) this.fail('load inventory', error);
    return (data ?? []) as ListingOverview[];
  }

  async batches(): Promise<Array<InventoryBatch & { listing: { seller_sku: string; product: { title: string } } }>> {
    const { data, error } = await this.db
      .from('inventory_batches')
      .select(
        'id, listing_id, source, acquired_on, available_on, quantity_purchased, quantity_remaining, landed_unit_cost_cents, cost_verified, protection_expires_on, notes, supplier:suppliers(name), listing:listings(seller_sku, product:products(title))',
      )
      .order('acquired_on', { ascending: false });
    if (error) this.fail('load batches', error);
    return (data ?? []) as never;
  }

  async removalCandidates(status: 'pending' | 'decided'): Promise<RemovalCandidate[]> {
    let q = this.db.from('removal_candidates').select('*');
    q = status === 'pending' ? q.eq('status', 'pending') : q.neq('status', 'pending');
    const { data, error } = await q.order('days_without_sale', { ascending: false }).limit(500);
    if (error) this.fail('load removal suggestions', error);
    return (data ?? []) as RemovalCandidate[];
  }

  /** Records the owner's decision. The DB stamps who/when and rejects anything but pending → approved/denied. */
  async decideRemoval(
    id: string,
    decision: 'approved' | 'denied',
    removalType: RemovalType,
    quantity: number,
    denyReason?: string,
  ): Promise<void> {
    const patch: Record<string, unknown> = { status: decision, removal_type: removalType, quantity };
    if (decision === 'denied') patch['deny_reason'] = denyReason?.slice(0, 500) || null;
    const { error } = await this.db.from('removal_candidates').update(patch).eq('id', id).eq('status', 'pending');
    if (error) this.fail('save the decision', error);
  }

  /** Newest row per listing from a table ordered newest first. */
  private latestPerListing<T extends { listing_id: string }>(rows: unknown): Map<string, T> {
    const map = new Map<string, T>();
    for (const r of Array.isArray(rows) ? (rows as T[]) : []) if (!map.has(r.listing_id)) map.set(r.listing_id, r);
    return map;
  }

  /** Everything the pricing preview needs besides listings and batches. Read-only. */
  async pricingInputs(): Promise<{
    fees: Map<string, FeeEstimate>;
    market: Map<string, PricingSnapshot>;
    listings: Map<string, ListingPricingRow>;
    rules: LifecycleRuleRow[];
  }> {
    const [fees, market, listings, rules] = await Promise.all([
      this.db.from('fee_estimates')
        .select('listing_id, at_price_cents, referral_fee_cents, fulfillment_fee_cents, other_fees_cents, estimated_at')
        .order('estimated_at', { ascending: false }).limit(5000),
      this.db.from('pricing_snapshots')
        .select('listing_id, captured_at, featured_offer_price_cents, lowest_price_cents, we_hold_featured_offer')
        .order('captured_at', { ascending: false }).limit(5000),
      this.db.from('listings')
        .select('id, price_cents, owner_min_price_cents, owner_max_price_cents, repricing_enabled, last_price_change_at')
        .limit(5000),
      this.db.from('lifecycle_rules').select('stage, scope, min_age_days, max_age_days, min_roi_bps').eq('scope', 'global').order('min_age_days'),
    ]);
    for (const [label, r] of [['load fee estimates', fees], ['load market prices', market], ['load listings', listings], ['load lifecycle rules', rules]] as const) {
      if (r.error) this.fail(label, r.error);
    }
    const listingMap = new Map<string, ListingPricingRow>();
    for (const l of Array.isArray(listings.data) ? (listings.data as ListingPricingRow[]) : []) listingMap.set(l.id, l);
    return {
      fees: this.latestPerListing<FeeEstimate>(fees.data),
      market: this.latestPerListing<PricingSnapshot>(market.data),
      listings: listingMap,
      rules: Array.isArray(rules.data) ? (rules.data as LifecycleRuleRow[]) : [],
    };
  }

  /** Seller SKUs in the account, for matching an import file before it is sent. */
  async skus(): Promise<Set<string>> {
    const { data, error } = await this.db.from('listings').select('seller_sku').limit(20000);
    if (error) this.fail('load SKUs', error);
    return new Set(((data ?? []) as Array<{ seller_sku: string }>).map((r) => r.seller_sku));
  }

  /** Imports cost rows in one transaction (database re-validates and computes landed cost). */
  async importCosts(orgId: string, fileName: string, rows: CostImportRow[]): Promise<{ import_id: string; inserted: number; filled: number }> {
    const payload = rows.map((r) => ({
      sku: r.sku, quantity: r.quantity, remaining: r.remaining, purchase_total_cents: r.purchaseTotalCents,
      sales_tax_cents: r.salesTaxCents, shipping_cents: r.shippingCents, prep_cents: r.prepCents, labeling_cents: r.labelingCents,
      inbound_freight_cents: r.inboundFreightCents, other_cents: r.otherCents, discounts_cents: r.discountsCents,
      purchase_date: r.purchaseDate, supplier: r.supplier, notes: r.notes,
    }));
    const { data, error } = await this.db.rpc('import_cost_batches', { p_org_id: orgId, p_file_name: fileName, p_rows: payload });
    if (error) this.fail('import costs', error);
    return data as { import_id: string; inserted: number; filled: number };
  }

  async costImports(limit = 20): Promise<CostImport[]> {
    const { data, error } = await this.db
      .from('cost_imports')
      .select('id, file_name, inserted_count, filled_count, created_at, undone_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.fail('load imports', error);
    return (data ?? []) as CostImport[];
  }

  async undoCostImport(id: string): Promise<{ deleted: number; reset: number }> {
    const { data, error } = await this.db.rpc('undo_cost_import', { p_import_id: id });
    if (error) this.fail('undo import', error);
    return data as { deleted: number; reset: number };
  }

  async loadSettings(): Promise<AppSettings | null> {
    const { data, error } = await this.db.from('application_settings').select('*').limit(1).maybeSingle();
    if (error) this.fail('load settings', error);
    this.settings.set((data as AppSettings | null) ?? null);
    return this.settings();
  }

  async saveSettings(orgId: string, patch: Partial<AppSettings>): Promise<void> {
    const { error } = await this.db.from('application_settings').update(patch).eq('org_id', orgId);
    if (error) this.fail('save settings', error);
    await this.loadSettings();
  }

  async auditLog(limit = 200): Promise<AuditEntry[]> {
    const { data, error } = await this.db
      .from('audit_logs')
      .select('id, actor_type, action, entity, entity_id, reason, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.fail('load the activity log', error);
    return (data ?? []) as AuditEntry[];
  }
}
