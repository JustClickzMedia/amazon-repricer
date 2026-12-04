import { parseAppConfig } from './app-config';
import { toCsv } from './csv';
import { BpsPipe, CentsPipe, labelize } from './format';
import { NAV_ITEMS } from './nav';

describe('runtime config', () => {
  const good = { supabaseUrl: 'https://abcdefgh.supabase.co', supabasePublishableKey: 'sb_publishable_1234567890abcdef' };

  it('accepts a valid public config', () => {
    expect(parseAppConfig(good).idleSignOutMinutes).toBe(30);
  });
  it('refuses a secret key in browser config', () => {
    expect(() => parseAppConfig({ ...good, supabasePublishableKey: 'sb_secret_1234567890abcdef' })).toThrow();
    expect(() => parseAppConfig({ ...good, supabasePublishableKey: 'xxxxxxxx.service_role.yyyyyyyyyy' })).toThrow();
  });
  it('rejects non-Supabase URLs', () => {
    expect(() => parseAppConfig({ ...good, supabaseUrl: 'http://evil.example.com' })).toThrow();
  });
  it('clamps the idle timeout', () => {
    expect(parseAppConfig({ ...good, idleSignOutMinutes: 1 }).idleSignOutMinutes).toBe(30);
    expect(parseAppConfig({ ...good, idleSignOutMinutes: 60 }).idleSignOutMinutes).toBe(60);
  });
});

describe('CSV export', () => {
  it('neutralizes spreadsheet formulas', () => {
    const csv = toCsv(['a'], [['=HYPERLINK("x")'], ['+1'], ['-2'], ['@SUM(A1)'], ['plain']]);
    const lines = csv.split('\r\n');
    expect(lines[1]).toBe(`"'=HYPERLINK(""x"")"`);
    expect(lines[2]).toBe(`'+1`);
    expect(lines[5]).toBe('plain');
  });
  it('keeps real negative numbers as numbers', () => {
    expect(toCsv(['n'], [[-5]])).toBe('n\r\n-5');
  });
});

describe('formatting', () => {
  it('formats cents and basis points, never inventing zeros', () => {
    expect(new CentsPipe().transform(1234)).toBe('$12.34');
    expect(new CentsPipe().transform(null)).toBe('—');
    expect(new BpsPipe().transform(1500)).toBe('15.0%');
    expect(labelize('return_to_owner')).toBe('Return to owner');
  });
});

describe('navigation', () => {
  it('has all 13 spec sections plus Removal Review, with unique paths', () => {
    expect(NAV_ITEMS.length).toBe(14);
    expect(new Set(NAV_ITEMS.map((n) => n.path)).size).toBe(14);
    expect(NAV_ITEMS.some((n) => n.path === 'removal-review')).toBe(true);
  });
});
