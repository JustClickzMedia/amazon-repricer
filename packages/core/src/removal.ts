import { ageInDays } from './lifecycle.js';

/** Owner-chosen removal outcome, sent to Amazon as RemovalDisposition. */
export type RemovalType = 'dispose' | 'return_to_owner';

export const DEFAULT_REMOVAL_TYPE: RemovalType = 'dispose';

export interface RemovalSettings {
  /** Days without a sale before an item becomes a removal candidate. */
  noSaleWindowDays: number;
  /** Days a denied item stays hidden before it can be suggested again. */
  denySnoozeDays: number;
  /** Whether batches still inside their protection period may be suggested. */
  includeProtectedBatches: boolean;
  defaultRemovalType: RemovalType;
}

export const DEFAULT_REMOVAL_SETTINGS: RemovalSettings = {
  noSaleWindowDays: 180,
  denySnoozeDays: 30,
  includeProtectedBatches: false,
  defaultRemovalType: DEFAULT_REMOVAL_TYPE,
};

export interface RemovalCandidateInput {
  availableUnits: number;
  /** Date the SKU became available for sale (used when it has never sold). */
  availableSince: Date;
  lastSaleAt: Date | null;
  hasProtectedBatch: boolean;
  /** End of the snooze set by the owner's last Deny, if any. */
  snoozedUntil: Date | null;
}

export interface RemovalEligibility {
  eligible: boolean;
  daysWithoutSale: number;
  reason: string;
}

/**
 * Decides whether a SKU should be SHOWN in the Removal Review queue.
 * It never removes anything: removal happens only after the owner clicks
 * Approve on that item (guardrail 16).
 */
export function removalEligibility(
  input: RemovalCandidateInput,
  settings: RemovalSettings,
  asOf: Date,
): RemovalEligibility {
  const since = input.lastSaleAt ?? input.availableSince;
  const daysWithoutSale = ageInDays(since, asOf);
  if (input.availableUnits <= 0) return { eligible: false, daysWithoutSale, reason: 'no units available' };
  if (input.snoozedUntil && input.snoozedUntil > asOf) {
    return { eligible: false, daysWithoutSale, reason: 'snoozed after owner denied' };
  }
  if (input.hasProtectedBatch && !settings.includeProtectedBatches) {
    return { eligible: false, daysWithoutSale, reason: 'has a batch inside its protection period' };
  }
  if (daysWithoutSale < settings.noSaleWindowDays) {
    return { eligible: false, daysWithoutSale, reason: `sold within ${settings.noSaleWindowDays} days` };
  }
  return {
    eligible: true,
    daysWithoutSale,
    reason: input.lastSaleAt
      ? `no sale in ${daysWithoutSale} days`
      : `never sold in ${daysWithoutSale} days since available`,
  };
}
