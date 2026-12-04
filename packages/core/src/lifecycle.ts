/**
 * Inventory lifecycle stages and the owner-configurable rules that map
 * inventory age to a stage. Defaults mirror the spec (section 8) and are
 * stored per account in the lifecycle_rules table; nothing here is hard policy.
 */
export type LifecycleStage =
  | 'maximum_profitability'
  | 'competitive_profitability'
  | 'capital_protection'
  | 'controlled_clearance'
  | 'aggressive_clearance'
  | 'capital_recovery'
  | 'liquidation_review';

export interface LifecycleRule {
  stage: LifecycleStage;
  /** Inclusive lower bound in days. */
  minAgeDays: number;
  /** Inclusive upper bound in days; null means open-ended. */
  maxAgeDays: number | null;
  /** Minimum target ROI in basis points (3000 = 30%); null = owner-defined. */
  minRoiBps: number | null;
}

export const DEFAULT_LIFECYCLE_RULES: readonly LifecycleRule[] = [
  { stage: 'maximum_profitability', minAgeDays: 0, maxAgeDays: 30, minRoiBps: 3000 },
  { stage: 'competitive_profitability', minAgeDays: 31, maxAgeDays: 60, minRoiBps: 1500 },
  { stage: 'capital_protection', minAgeDays: 61, maxAgeDays: 90, minRoiBps: 0 },
  { stage: 'controlled_clearance', minAgeDays: 91, maxAgeDays: 120, minRoiBps: -1000 },
  { stage: 'aggressive_clearance', minAgeDays: 121, maxAgeDays: 150, minRoiBps: -2000 },
  { stage: 'capital_recovery', minAgeDays: 151, maxAgeDays: 180, minRoiBps: -3000 },
  { stage: 'liquidation_review', minAgeDays: 181, maxAgeDays: null, minRoiBps: null },
];

const DAY_MS = 86_400_000;

/** Whole days between two dates (UTC calendar days), never negative. */
export function ageInDays(from: Date, asOf: Date): number {
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const end = Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate());
  return Math.max(0, Math.floor((end - start) / DAY_MS));
}

/** Validates that rules are sorted, contiguous and cover age 0 upward with no gaps. */
export function validateLifecycleRules(rules: readonly LifecycleRule[]): void {
  if (rules.length === 0) throw new Error('at least one lifecycle rule is required');
  let expectedMin = 0;
  rules.forEach((rule, i) => {
    if (rule.minAgeDays !== expectedMin) {
      throw new Error(`rule ${i} (${rule.stage}) should start at day ${expectedMin}`);
    }
    const last = i === rules.length - 1;
    if (last && rule.maxAgeDays !== null) throw new Error('last rule must be open-ended');
    if (!last) {
      if (rule.maxAgeDays === null || rule.maxAgeDays < rule.minAgeDays) {
        throw new Error(`rule ${i} (${rule.stage}) has an invalid upper bound`);
      }
      expectedMin = rule.maxAgeDays + 1;
    }
  });
}

export function stageForAge(ageDays: number, rules: readonly LifecycleRule[] = DEFAULT_LIFECYCLE_RULES): LifecycleRule {
  const match = rules.find(
    (r) => ageDays >= r.minAgeDays && (r.maxAgeDays === null || ageDays <= r.maxAgeDays),
  );
  if (!match) throw new Error(`no lifecycle rule covers age ${ageDays}`);
  return match;
}

/** True while a batch is inside its profit-protection period (no knowing sale below break-even). */
export function isProtected(availableDate: Date, protectionDays: number, asOf: Date): boolean {
  return ageInDays(availableDate, asOf) < protectionDays;
}
