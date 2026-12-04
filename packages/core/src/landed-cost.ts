import { assertCents, divideRoundUp, type Cents } from './money.js';

/** Totals for one purchase batch, in cents, as entered or imported by the owner. */
export interface BatchCostInput {
  quantity: number;
  purchasePriceTotal: Cents;
  salesTax?: Cents;
  shipping?: Cents;
  prep?: Cents;
  labeling?: Cents;
  inboundFreight?: Cents;
  otherCosts?: Cents;
  /** Discounts and coupons, entered as a positive number and subtracted. */
  discounts?: Cents;
}

export interface LandedCost {
  totalCents: Cents;
  perUnitCents: Cents;
}

/**
 * Landed cost per unit = (purchase + tax + shipping + prep + labeling +
 * inbound freight + other − discounts) ÷ quantity, rounded UP to the cent.
 * Costs included here must never be subtracted again in the profit formula.
 */
export function landedCost(input: BatchCostInput): LandedCost {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new RangeError('quantity must be a positive integer');
  }
  const parts: Array<[string, number | undefined]> = [
    ['purchasePriceTotal', input.purchasePriceTotal],
    ['salesTax', input.salesTax],
    ['shipping', input.shipping],
    ['prep', input.prep],
    ['labeling', input.labeling],
    ['inboundFreight', input.inboundFreight],
    ['otherCosts', input.otherCosts],
    ['discounts', input.discounts],
  ];
  for (const [label, value] of parts) {
    if (value !== undefined) {
      assertCents(value, label);
      if (value < 0) throw new RangeError(`${label} cannot be negative`);
    }
  }
  const total =
    input.purchasePriceTotal +
    (input.salesTax ?? 0) +
    (input.shipping ?? 0) +
    (input.prep ?? 0) +
    (input.labeling ?? 0) +
    (input.inboundFreight ?? 0) +
    (input.otherCosts ?? 0) -
    (input.discounts ?? 0);
  if (total < 0) throw new RangeError('discounts exceed total cost');
  return { totalCents: total, perUnitCents: divideRoundUp(total, input.quantity) };
}
