import { PREORDER_DEPOSIT_DEADLINE_DAYS } from "@/lib/config/domain";

export const COMMITTED_PREORDER_STATUSES = [
  "CONFIRMED",
  "DEPOSIT_PAID",
  "PAID",
  "SHIPPED",
  "DELIVERED",
] as const;

export type CommittedPreOrderStatus =
  (typeof COMMITTED_PREORDER_STATUSES)[number];

export interface HarvestLeftoverTransferEligibility {
  remainingQuantity: number;
  alreadyTransferred: boolean;
  blockedByPendingPreOrders: boolean;
  canTransfer: boolean;
}

/**
 * Evaluates leftover-transfer eligibility for a harvest announcement.
 * Timing is dynamically controlled by the Supplier as long as unreserved stock remains,
 * the announcement has not already been transferred, and no PENDING pre-orders await action.
 */
export function getHarvestLeftoverTransferEligibility(input: {
  estimatedQuantity: number;
  totalReservedQuantity: number;
  transferredAt?: Date | string | null;
  pendingPreOrderCount?: number;
}): HarvestLeftoverTransferEligibility {
  const remainingQuantity = Math.max(
    0,
    input.estimatedQuantity - input.totalReservedQuantity,
  );
  const alreadyTransferred = Boolean(input.transferredAt);
  const blockedByPendingPreOrders = (input.pendingPreOrderCount ?? 0) > 0;
  const canTransfer =
    !alreadyTransferred && remainingQuantity > 0 && !blockedByPendingPreOrders;

  return {
    remainingQuantity,
    alreadyTransferred,
    blockedByPendingPreOrders,
    canTransfer,
  };
}

/**
 * Returns end-of-harvest-day timestamp in WIB (23:59:59.999 WIB = 16:59:59.999Z)
 * matching the server payment deadline calculation.
 */
export function harvestDayEndWibMs(harvestDate: Date | string): number {
  const isoDate =
    typeof harvestDate === "string"
      ? harvestDate.slice(0, 10)
      : harvestDate.toISOString().slice(0, 10);
  return new Date(`${isoDate}T16:59:59.999Z`).getTime();
}

/**
 * Checks whether approving a PENDING pre-order now would leave fewer than
 * `deadlineDays` before harvest day end (WIB).
 */
export function isHarvestWithinDepositWindow(
  harvestDate: Date | string,
  deadlineDays = PREORDER_DEPOSIT_DEADLINE_DAYS,
  nowMs = Date.now(),
): boolean {
  const depositWindowMs = deadlineDays * 24 * 60 * 60 * 1000;
  return nowMs + depositWindowMs > harvestDayEndWibMs(harvestDate);
}
