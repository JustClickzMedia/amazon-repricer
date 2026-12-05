import { landedCost, type BatchCostInput } from './landed-cost.js';

/**
 * Cost import (Phase 2): parse a CSV export (InventoryLab, a spreadsheet saved
 * as CSV, or a hand-made file), map its columns, and validate every row before
 * anything is written. Pure functions; the database re-validates on insert
 * (landed cost is recomputed by a trigger, role and SKU are checked by the
 * import function).
 */

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

export type ImportField =
  | 'sku'
  | 'quantity'
  | 'remaining'
  | 'unit_cost'
  | 'total_cost'
  | 'sales_tax'
  | 'shipping'
  | 'prep'
  | 'labeling'
  | 'inbound_freight'
  | 'other'
  | 'discounts'
  | 'purchase_date'
  | 'supplier'
  | 'notes';

export const IMPORT_FIELDS: ReadonlyArray<{ field: ImportField; label: string; required?: boolean }> = [
  { field: 'sku', label: 'Seller SKU', required: true },
  { field: 'quantity', label: 'Quantity bought', required: true },
  { field: 'remaining', label: 'Units still in stock' },
  { field: 'unit_cost', label: 'Cost per unit' },
  { field: 'total_cost', label: 'Total cost (all units)' },
  { field: 'sales_tax', label: 'Sales tax' },
  { field: 'shipping', label: 'Shipping to you' },
  { field: 'prep', label: 'Prep' },
  { field: 'labeling', label: 'Labeling' },
  { field: 'inbound_freight', label: 'Inbound shipping to Amazon' },
  { field: 'other', label: 'Other costs' },
  { field: 'discounts', label: 'Discounts / coupons' },
  { field: 'purchase_date', label: 'Purchase date' },
  { field: 'supplier', label: 'Supplier' },
  { field: 'notes', label: 'Notes' },
];

/** Header names recognised automatically (compared lower-case, punctuation removed). */
const SYNONYMS: Record<ImportField, string[]> = {
  sku: ['sku', 'msku', 'sellersku', 'merchantsku', 'listingsku'],
  quantity: ['quantity', 'qty', 'units', 'quantitypurchased', 'qtypurchased', 'unitspurchased', 'quantitybought'],
  remaining: ['remaining', 'qtyremaining', 'quantityremaining', 'instock', 'onhand', 'unitsremaining', 'unitsinstock', 'unitsstillinstock', 'stillinstock'],
  unit_cost: ['unitcost', 'costperunit', 'buycost', 'costunit', 'cost', 'purchasecost', 'purchaseprice', 'costeach', 'buyprice'],
  total_cost: ['totalcost', 'totalpurchasecost', 'extendedcost', 'totalbuycost', 'linetotal'],
  sales_tax: ['salestax', 'tax'],
  shipping: ['shipping', 'shippingcost', 'shippingtoyou', 'freightin'],
  prep: ['prep', 'prepcost', 'prepfee'],
  labeling: ['labeling', 'labelling', 'labelcost', 'labels'],
  inbound_freight: ['inboundfreight', 'inboundshipping', 'shippingtoamazon', 'inboundcost'],
  other: ['other', 'othercost', 'othercosts', 'misc', 'miscellaneous'],
  discounts: ['discount', 'discounts', 'coupon', 'coupons', 'rebate'],
  purchase_date: ['purchasedate', 'datepurchased', 'date', 'boughton', 'acquiredon', 'orderdate'],
  supplier: ['supplier', 'source', 'vendor', 'store', 'boughtfrom'],
  notes: ['notes', 'note', 'comments', 'comment'],
};

export type ColumnMap = Partial<Record<ImportField, number>>;

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

/** Rejects content that is not text (NUL bytes or invalid UTF-8): the CSV equivalent of a magic-byte check. */
export function assertTextFile(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new RangeError('File is larger than 5 MB');
  if (bytes.includes(0)) throw new Error('This is not a text CSV file');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    throw new Error('This is not a text CSV file (it is not UTF-8)');
  }
}

/** RFC 4180 CSV parser (quotes, doubled quotes, commas and newlines inside quotes, CRLF). */
export function parseCsv(text: string): ParsedCsv {
  const out: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c.trim() !== '')) out.push(row);
      row = [];
      if (out.length > MAX_IMPORT_ROWS + 1) throw new RangeError(`More than ${MAX_IMPORT_ROWS} rows; split the file`);
    } else field += ch;
  }
  if (quoted) throw new Error('A quoted value is never closed');
  row.push(field);
  if (row.some((c) => c.trim() !== '')) out.push(row);
  if (out.length === 0) throw new Error('The file is empty');
  const [headers, ...rows] = out;
  if (rows.length > MAX_IMPORT_ROWS) throw new RangeError(`More than ${MAX_IMPORT_ROWS} rows; split the file`);
  return { headers: headers!.map((h) => h.trim()), rows };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Guesses which column holds each field from the header names. */
export function guessColumns(headers: readonly string[]): ColumnMap {
  const map: ColumnMap = {};
  const used = new Set<number>();
  // Exact synonym matches first, in field order, so "cost" does not steal "total cost".
  for (const { field } of IMPORT_FIELDS) {
    const idx = headers.findIndex((h, i) => !used.has(i) && SYNONYMS[field].includes(norm(h)));
    if (idx >= 0) { map[field] = idx; used.add(idx); }
  }
  if (map.unit_cost !== undefined && map.total_cost !== undefined) {
    // Both found: keep both; validation prefers total when present.
  }
  return map;
}

/** Parses money like "12.34", "$1,234.5", "(3.00)" → cents. Empty → null. Negative → error. */
export function parseMoney(raw: string | undefined): number | null {
  const t = (raw ?? '').trim();
  if (t === '') return null;
  const cleaned = t.replace(/[$,\s]/g, '');
  if (/^\(.*\)$/.test(cleaned) || cleaned.startsWith('-')) throw new RangeError('cannot be negative');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) throw new RangeError(`"${t}" is not an amount`);
  const [whole, frac = ''] = cleaned.split('.');
  // Round half up to the cent (spreadsheets often carry 3+ decimals).
  const cents = Number(whole) * 100 + Number((frac + '000').slice(0, 2));
  const third = Number((frac + '000')[2]);
  const value = third >= 5 ? cents + 1 : cents;
  if (!Number.isSafeInteger(value)) throw new RangeError('amount is too large');
  return value;
}

/** Parses YYYY-MM-DD or M/D/YYYY (US) → YYYY-MM-DD. Empty → null. */
export function parseDate(raw: string | undefined): string | null {
  const t = (raw ?? '').trim();
  if (t === '') return null;
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (match) { y = +match[1]!; m = +match[2]!; d = +match[3]!; }
  else if ((match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t))) {
    m = +match[1]!; d = +match[2]!; y = +match[3]!; if (y < 100) y += 2000;
  } else throw new RangeError(`"${t}" is not a date (use YYYY-MM-DD or MM/DD/YYYY)`);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw new RangeError(`"${t}" is not a real date`);
  return dt.toISOString().slice(0, 10);
}

export interface CostImportRow {
  line: number;
  sku: string;
  quantity: number;
  /** Units of this purchase still in stock (defaults to quantity). */
  remaining: number;
  purchaseTotalCents: number;
  salesTaxCents: number;
  shippingCents: number;
  prepCents: number;
  labelingCents: number;
  inboundFreightCents: number;
  otherCents: number;
  discountsCents: number;
  purchaseDate: string;
  supplier: string | null;
  notes: string | null;
  landedUnitCostCents: number;
}

export interface RowError {
  line: number;
  sku: string;
  message: string;
}

export interface ValidationResult {
  rows: CostImportRow[];
  errors: RowError[];
}

export function missingRequired(map: ColumnMap): string[] {
  const missing: string[] = [];
  if (map.sku === undefined) missing.push('Seller SKU');
  if (map.quantity === undefined) missing.push('Quantity bought');
  if (map.unit_cost === undefined && map.total_cost === undefined) missing.push('Cost per unit or Total cost');
  return missing;
}

/** Validates every row. `today` (YYYY-MM-DD) is the default purchase date and the latest allowed. */
export function validateCostRows(parsed: ParsedCsv, map: ColumnMap, today: string): ValidationResult {
  const missing = missingRequired(map);
  if (missing.length) throw new Error(`Choose a column for: ${missing.join(', ')}`);
  const result: ValidationResult = { rows: [], errors: [] };
  const cell = (r: string[], f: ImportField) => (map[f] === undefined ? undefined : r[map[f]!]);

  parsed.rows.forEach((r, i) => {
    const line = i + 2; // 1-based, after the header
    const sku = (cell(r, 'sku') ?? '').trim();
    const fail = (message: string) => result.errors.push({ line, sku, message });
    if (!sku) return fail('SKU is empty');
    if (sku.length > 40) return fail('SKU is longer than 40 characters');
    const qtyText = (cell(r, 'quantity') ?? '').trim().replace(/,/g, '');
    if (!/^\d+$/.test(qtyText) || Number(qtyText) <= 0 || Number(qtyText) > 1_000_000) return fail('Quantity must be a whole number above 0');
    const quantity = Number(qtyText);
    const remText = (cell(r, 'remaining') ?? '').trim().replace(/,/g, '');
    if (remText !== '' && (!/^\d+$/.test(remText) || Number(remText) > quantity)) return fail('Units still in stock must be a whole number no larger than the quantity bought');
    const remaining = remText === '' ? quantity : Number(remText);

    const money = (f: ImportField, label: string): number | null | undefined => {
      try {
        return parseMoney(cell(r, f));
      } catch (e) {
        fail(`${label} ${(e as Error).message}`);
        return undefined;
      }
    };
    const unit = money('unit_cost', 'Cost per unit');
    const total = money('total_cost', 'Total cost');
    const parts = {
      sales_tax: money('sales_tax', 'Sales tax'),
      shipping: money('shipping', 'Shipping'),
      prep: money('prep', 'Prep'),
      labeling: money('labeling', 'Labeling'),
      inbound_freight: money('inbound_freight', 'Inbound shipping'),
      other: money('other', 'Other costs'),
      discounts: money('discounts', 'Discounts'),
    };
    if (unit === undefined || total === undefined || Object.values(parts).some((v) => v === undefined)) return;
    const purchaseTotal = total ?? (unit !== null ? unit * quantity : null);
    if (purchaseTotal === null) return fail('No cost given');
    if (purchaseTotal === 0) return fail('Cost is zero; leave the row out if the cost is unknown');

    let purchaseDate: string;
    try {
      purchaseDate = parseDate(cell(r, 'purchase_date')) ?? today;
    } catch (e) {
      return fail((e as Error).message);
    }
    if (purchaseDate > today) return fail('Purchase date is in the future');

    const input: BatchCostInput = {
      quantity,
      purchasePriceTotal: purchaseTotal,
      salesTax: parts.sales_tax ?? 0,
      shipping: parts.shipping ?? 0,
      prep: parts.prep ?? 0,
      labeling: parts.labeling ?? 0,
      inboundFreight: parts.inbound_freight ?? 0,
      otherCosts: parts.other ?? 0,
      discounts: parts.discounts ?? 0,
    };
    let landed: number;
    try {
      landed = landedCost(input).perUnitCents;
    } catch (e) {
      return fail((e as Error).message);
    }
    const supplier = (cell(r, 'supplier') ?? '').trim().slice(0, 200) || null;
    const notes = (cell(r, 'notes') ?? '').trim().slice(0, 500) || null;
    result.rows.push({
      line, sku, quantity, remaining, purchaseTotalCents: purchaseTotal,
      salesTaxCents: input.salesTax!, shippingCents: input.shipping!, prepCents: input.prep!, labelingCents: input.labeling!,
      inboundFreightCents: input.inboundFreight!, otherCents: input.otherCosts!, discountsCents: input.discounts!,
      purchaseDate, supplier, notes, landedUnitCostCents: landed,
    });
  });
  return result;
}
