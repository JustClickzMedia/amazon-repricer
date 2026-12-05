import { describe, expect, it } from 'vitest';
import { assertTextFile, guessColumns, parseCsv, parseDate, parseMoney, validateCostRows } from './index.js';

const today = '2026-12-05';

describe('CSV parsing', () => {
  it('handles quotes, commas, doubled quotes, CRLF and a BOM', () => {
    const text = assertTextFile(new TextEncoder().encode('﻿SKU,Title,Cost\r\nA-1,"Book, ""2nd"" ed.",3.50\r\nB-2,"Multi\nline",4\r\n'));
    const p = parseCsv(text);
    expect(p.headers).toEqual(['SKU', 'Title', 'Cost']);
    expect(p.rows).toEqual([['A-1', 'Book, "2nd" ed.', '3.50'], ['B-2', 'Multi\nline', '4']]);
  });

  it('rejects binary files, unclosed quotes and empty files', () => {
    expect(() => assertTextFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]))).toThrow(/not a text CSV/);
    expect(() => parseCsv('a,b\n"x,y')).toThrow(/never closed/);
    expect(() => parseCsv('\n\n')).toThrow(/empty/);
  });

  it('rejects files over 5 MB', () => {
    expect(() => assertTextFile(new Uint8Array(5 * 1024 * 1024 + 1).fill(65))).toThrow(/5 MB/);
  });
});

describe('column guessing', () => {
  it('maps common header names', () => {
    const m = guessColumns(['MSKU', 'Qty', 'Buy Cost', 'Total Cost', 'Purchase Date', 'Supplier', 'Notes']);
    expect(m).toEqual({ sku: 0, quantity: 1, unit_cost: 2, total_cost: 3, purchase_date: 4, supplier: 5, notes: 6 });
  });

  it('recognises every header in the downloadable sample file', () => {
    const m = guessColumns(['SKU', 'Quantity', 'Cost per unit', 'Sales tax', 'Shipping', 'Prep', 'Purchase date', 'Supplier', 'Units still in stock', 'Notes']);
    expect(Object.keys(m)).toHaveLength(10);
  });
});

describe('values', () => {
  it('parses money to cents, rounding half up', () => {
    expect(parseMoney('$1,234.56')).toBe(123456);
    expect(parseMoney('3.5')).toBe(350);
    expect(parseMoney('2.345')).toBe(235);
    expect(parseMoney('')).toBeNull();
    expect(() => parseMoney('-1')).toThrow();
    expect(() => parseMoney('(2.00)')).toThrow();
    expect(() => parseMoney('abc')).toThrow();
  });

  it('parses ISO and US dates and rejects impossible ones', () => {
    expect(parseDate('2026-11-03')).toBe('2026-11-03');
    expect(parseDate('11/3/2026')).toBe('2026-11-03');
    expect(parseDate('11/3/26')).toBe('2026-11-03');
    expect(() => parseDate('2/30/2026')).toThrow();
    expect(() => parseDate('03.11.2026')).toThrow();
  });
});

describe('row validation', () => {
  const csv = parseCsv(
    [
      'SKU,Qty,Cost,Shipping,Date,Supplier',
      'A-1,4,2.50,2.00,11/20/2026,Library sale',
      'B-2,3,,,2026-11-01,',
      ',1,1.00,,,',
      'C-3,two,1.00,,,',
      'D-4,2,-1,,,',
      'E-5,1,1.00,,2027-01-01,',
      'F-6,10,0,,,',
    ].join('\n'),
  );

  it('computes landed cost per unit and reports every bad row with its line', () => {
    const r = validateCostRows(csv, guessColumns(csv.headers), today);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ sku: 'A-1', quantity: 4, purchaseTotalCents: 1000, shippingCents: 200, landedUnitCostCents: 300, purchaseDate: '2026-11-20', supplier: 'Library sale' });
    expect(r.errors.map((e) => [e.line, e.sku])).toEqual([[3, 'B-2'], [4, ''], [5, 'C-3'], [6, 'D-4'], [7, 'E-5'], [8, 'F-6']]);
    expect(r.errors.find((e) => e.sku === 'E-5')!.message).toMatch(/future/);
  });

  it('prefers the total cost column when both are present and rounds the unit cost up', () => {
    const p = parseCsv('SKU,Qty,Unit Cost,Total Cost\nA,3,9.99,10.00');
    const r = validateCostRows(p, guessColumns(p.headers), today);
    expect(r.rows[0]!.purchaseTotalCents).toBe(1000);
    expect(r.rows[0]!.landedUnitCostCents).toBe(334);
  });

  it('refuses to run without the required columns', () => {
    const p = parseCsv('SKU,Price\nA,1');
    expect(() => validateCostRows(p, guessColumns(p.headers), today)).toThrow(/Quantity/);
  });

  it('reads units still in stock and rejects more than were bought', () => {
    const p = parseCsv('SKU,Qty,Cost,In Stock\nA,5,1.00,2\nB,5,1.00,6\nC,5,1.00,');
    const r = validateCostRows(p, guessColumns(p.headers), today);
    expect(r.rows.map((x) => [x.sku, x.remaining])).toEqual([['A', 2], ['C', 5]]);
    expect(r.errors[0]!.sku).toBe('B');
  });

  it('defaults the purchase date to today', () => {
    const p = parseCsv('SKU,Qty,Cost\nA,1,1.00');
    expect(validateCostRows(p, guessColumns(p.headers), today).rows[0]!.purchaseDate).toBe(today);
  });
});
