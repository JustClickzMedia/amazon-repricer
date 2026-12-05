import { assertCents, type Cents } from './money.js';
import { DEFAULT_LIFECYCLE_RULES, stageForAge, type LifecycleRule, type LifecycleStage } from './lifecycle.js';
import { minPriceForRoi, profitAt, validateFeeModel, type FeeModel } from './profit.js';

/**
 * Deterministic pricing engine (Phase 3). Given one listing's costs, batches,
 * fees, market snapshot and the owner's settings, it returns a floor, a
 * ceiling and a recommendation. It never talks to Amazon and never decides
 * whether a change is executed: the operating mode (monitoring / approval /
 * autonomous) is applied by the job that calls it. See docs/REPRICING_RULES.md.
 */

export interface PricingSettings {
  protectionDays: number;
  /** Largest loss allowed, as bps of landed cost (3000 = may lose up to 30%). Guardrail 3. */
  maxLossBps: number;
  /** Added to the cost basis when any cost is estimated (200 = 2%). */
  uncertainCostBufferBps: number;
  /** Max price cut in one clearance step (300 = 3%). */
  maxClearanceCutBps: number;
  /** Hours between clearance steps on the same SKU (24 = one step per day). */
  clearanceIntervalHours: number;
  /** Max price change in one run, either direction (1000 = 10%). Raises to the floor are exempt. */
  maxStepBps: number;
  /** Minutes between automated changes to the same SKU. */
  cooldownMinutes: number;
  /** Market data older than this is stale: no price cuts are based on it. Guardrail 5. */
  maxMarketDataAgeMinutes: number;
  /** Default ceiling headroom above the reference price when the owner has no maximum (2500 = 25%). */
  ceilingHeadroomBps: number;
  lifecycleRules: readonly LifecycleRule[];
}

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  protectionDays: 90,
  maxLossBps: 3000,
  uncertainCostBufferBps: 200,
  maxClearanceCutBps: 300,
  clearanceIntervalHours: 24,
  maxStepBps: 1000,
  cooldownMinutes: 60,
  maxMarketDataAgeMinutes: 60,
  ceilingHeadroomBps: 2500,
  lifecycleRules: DEFAULT_LIFECYCLE_RULES,
};

export interface PricingBatch {
  remainingUnits: number;
  landedUnitCostCents: Cents;
  /** Whether this batch's cost was verified by the owner (not estimated or missing). */
  costVerified: boolean;
  /** Whole days since the batch became available for sale. */
  ageDays: number;
}

export interface MarketSnapshot {
  featuredOfferPriceCents: Cents | null;
  lowestPriceCents: Cents | null;
  weHoldFeaturedOffer: boolean;
  observedAt: Date;
}

export interface PricingInput {
  currentPriceCents: Cents;
  batches: readonly PricingBatch[];
  fees: FeeModel;
  allocatedOtherCents?: Cents;
  market: MarketSnapshot | null;
  ownerMinPriceCents?: Cents | null;
  ownerMaxPriceCents?: Cents | null;
  repricingEnabled: boolean;
  emergencyStop: boolean;
  lastPriceChangeAt: Date | null;
  asOf: Date;
  settings?: PricingSettings;
}

export type PricingAction = 'change' | 'hold' | 'skip';

export type PricingReason =
  | 'emergency_stop'
  | 'repricing_disabled'
  | 'no_units'
  | 'missing_cost'
  | 'no_feasible_floor'
  | 'below_floor'
  | 'cooldown'
  | 'stale_market_data'
  | 'no_market_data'
  | 'liquidation_review'
  | 'owner_max_below_floor'
  | 'step_limited'
  | 'at_target'
  | 'match_featured_offer'
  | 'clearance_step'
  | 'clearance_daily_limit'
  | 'held_featured_offer';

export interface PricingDecision {
  action: PricingAction;
  /** Every reason that shaped the decision, most important first. */
  reasons: PricingReason[];
  stage: LifecycleStage | null;
  /** Cost basis per unit: the most expensive remaining batch, plus any uncertainty buffer. */
  costBasisCents: Cents | null;
  /** Lowest price allowed now. Push this as the Automate Pricing minimum. */
  floorCents: Cents | null;
  ceilingCents: Cents | null;
  /** Price the engine would like before step limits and cooldown. */
  targetCents: Cents | null;
  /** Price to set when action is 'change'. */
  newPriceCents: Cents | null;
  /** Net profit per unit at the new (or current, if unchanged) price. */
  netProfitCents: Cents | null;
  roiBps: number | null;
}

const MINUTE_MS = 60_000;

function skip(reason: PricingReason, extra: Partial<PricingDecision> = {}): PricingDecision {
  return {
    action: 'skip',
    reasons: [reason],
    stage: null,
    costBasisCents: null,
    floorCents: null,
    ceilingCents: null,
    targetCents: null,
    newPriceCents: null,
    netProfitCents: null,
    roiBps: null,
    ...extra,
  };
}

const bps = (amount: Cents, rate: number) => Math.floor((amount * rate) / 10_000);

export function priceListing(input: PricingInput): PricingDecision {
  const s = input.settings ?? DEFAULT_PRICING_SETTINGS;
  assertCents(input.currentPriceCents, 'currentPriceCents');
  validateFeeModel(input.fees);

  // Guardrail 15: the emergency stop blocks everything.
  if (input.emergencyStop) return skip('emergency_stop');
  if (!input.repricingEnabled) return skip('repricing_disabled');

  const live = input.batches.filter((b) => b.remainingUnits > 0);
  if (live.length === 0) return skip('no_units');

  // Guardrail 2: never reprice with an unknown cost.
  if (live.some((b) => !Number.isSafeInteger(b.landedUnitCostCents) || b.landedUnitCostCents <= 0)) {
    return skip('missing_cost');
  }

  // Guardrail 12 / D-010: the floor follows the most expensive remaining batch.
  const maxCost = Math.max(...live.map((b) => b.landedUnitCostCents));
  const anyEstimated = live.some((b) => !b.costVerified);
  const costBasis = anyEstimated ? maxCost + Math.ceil((maxCost * s.uncertainCostBufferBps) / 10_000) : maxCost;

  // The stage follows the oldest stock (clearance pressure); protection follows the newest.
  const oldestAge = Math.max(...live.map((b) => b.ageDays));
  const stageRule = stageForAge(oldestAge, s.lifecycleRules);
  const anyProtected = live.some((b) => b.ageDays < s.protectionDays);

  // Minimum ROI for this listing: stage target, never below the loss limit
  // (guardrail 3), never below break-even while any batch is protected (guardrail 1).
  const liquidation = stageRule.minRoiBps === null;
  let minRoi = liquidation ? -s.maxLossBps : stageRule.minRoiBps!;
  minRoi = Math.max(minRoi, -s.maxLossBps);
  if (anyProtected) minRoi = Math.max(minRoi, 0);

  const costs = { landedCostCents: costBasis, allocatedOtherCents: input.allocatedOtherCents ?? 0 };
  const roiFloor = minPriceForRoi(minRoi, input.fees, costs);
  if (roiFloor === null) return skip('no_feasible_floor', { stage: stageRule.stage, costBasisCents: costBasis });
  // Guardrail 4: owner minimum always wins.
  const floor = Math.max(roiFloor, input.ownerMinPriceCents ?? 0);

  const reference = input.market?.featuredOfferPriceCents ?? input.currentPriceCents;
  let ceiling = input.ownerMaxPriceCents ?? Math.max(reference, input.currentPriceCents) + bps(Math.max(reference, input.currentPriceCents), s.ceilingHeadroomBps);
  const reasons: PricingReason[] = [];
  if (ceiling < floor) {
    // Owner max below the computed floor: protection wins; flag for review.
    if (input.ownerMaxPriceCents != null) reasons.push('owner_max_below_floor');
    ceiling = floor;
  }

  const base = { stage: stageRule.stage, costBasisCents: costBasis, floorCents: floor, ceilingCents: ceiling };
  const result = (action: PricingAction, target: Cents, price: Cents, why: PricingReason[]): PricingDecision => {
    const p = profitAt(price, input.fees, costs);
    return {
      ...base,
      action,
      reasons: [...why, ...reasons],
      targetCents: target,
      newPriceCents: action === 'change' ? price : null,
      netProfitCents: p.netProfitCents,
      roiBps: p.roiBps,
    };
  };

  const current = input.currentPriceCents;

  // Below the floor (costs changed, owner raised the minimum): raise now. Safe
  // direction, so neither the cooldown nor the step limit applies.
  if (current < floor) return result('change', floor, floor, ['below_floor']);

  const inCooldown =
    input.lastPriceChangeAt !== null && input.asOf.getTime() - input.lastPriceChangeAt.getTime() < s.cooldownMinutes * MINUTE_MS;

  // Liquidation review (181+ days): hold at or above the loss-limited floor; the owner decides.
  if (liquidation) return result('hold', current, current, ['liquidation_review']);

  // Market data quality (guardrails 5 and 11).
  const market = input.market;
  const stale = market !== null && input.asOf.getTime() - market.observedAt.getTime() > s.maxMarketDataAgeMinutes * MINUTE_MS;
  const featured = market && !stale ? market.featuredOfferPriceCents : null;

  // Target price for the stage.
  let target: Cents;
  let why: PricingReason;
  const clearance =
    stageRule.stage === 'controlled_clearance' || stageRule.stage === 'aggressive_clearance' || stageRule.stage === 'capital_recovery';
  if (clearance) {
    // Step down at most maxClearanceCutBps, and no further than the featured
    // offer when that is already below the current price.
    const stepDown = current - bps(current, s.maxClearanceCutBps);
    target = featured !== null && featured < current ? Math.max(featured, stepDown) : stepDown;
    why = 'clearance_step';
    const sinceChange = input.lastPriceChangeAt === null ? Infinity : input.asOf.getTime() - input.lastPriceChangeAt.getTime();
    if (target < current && sinceChange < s.clearanceIntervalHours * 60 * MINUTE_MS) {
      return result('hold', Math.max(target, floor), current, ['clearance_daily_limit', why]);
    }
  } else if (featured !== null) {
    target = featured;
    why = market!.weHoldFeaturedOffer && featured === current ? 'held_featured_offer' : 'match_featured_offer';
  } else {
    // No usable market price: keep the current price.
    return result('hold', current, current, [market === null ? 'no_market_data' : 'stale_market_data']);
  }

  target = Math.min(Math.max(target, floor), ceiling);
  if (target === current) return result('hold', target, current, ['at_target', why]);

  // A cut based on stale data is never made (a time-based clearance step is
  // allowed only when no market data contradicts it, i.e. featured is null because
  // there is none, not because it is stale).
  if (target < current && stale) return result('hold', target, current, ['stale_market_data', why]);
  if (inCooldown) return result('hold', target, current, ['cooldown', why]);

  const maxStep = Math.max(1, bps(current, s.maxStepBps));
  let next = target;
  const extra: PricingReason[] = [];
  if (Math.abs(target - current) > maxStep) {
    next = target > current ? current + maxStep : current - maxStep;
    next = Math.min(Math.max(next, floor), ceiling);
    extra.push('step_limited');
  }
  return result('change', target, next, [why, ...extra]);
}
