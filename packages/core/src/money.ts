/**
 * Money is always handled as integer cents. Floating-point dollars are never
 * used for financial arithmetic (see docs/DECISIONS.md, D-004).
 */
export type Cents = number;

export function assertCents(value: number, label = 'amount'): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be an integer number of cents, got ${value}`);
  }
  return value;
}

/** Converts a dollar string or number ("12.34", 12.34) to cents, rejecting more than 2 decimals. */
export function dollarsToCents(input: string | number): Cents {
  const text = typeof input === 'number' ? input.toString() : input.trim().replace(/^\$/, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) {
    throw new RangeError(`Not a valid dollar amount: "${input}"`);
  }
  const negative = text.startsWith('-');
  const [whole = '0', frac = ''] = text.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return assertCents(negative ? -cents : cents);
}

export function formatCents(cents: Cents, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}

/**
 * Divides cents and rounds UP to the next whole cent. Used for minimum prices
 * and per-unit costs so profit protection is never under-stated.
 */
export function divideRoundUp(numerator: Cents, denominator: number): Cents {
  if (denominator <= 0) throw new RangeError('denominator must be positive');
  return Math.ceil(numerator / denominator);
}
