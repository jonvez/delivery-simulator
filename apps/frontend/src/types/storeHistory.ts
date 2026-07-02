import type { OrderStatus } from './order';

/**
 * A single stop in a store account's delivery history (Per-Account view, Issue #3).
 */
export interface StoreHistoryStop {
  id: string;
  status: OrderStatus;
  createdAt: string;
  deliveredAt: string | null;
  /** Assigned rep's name, or null while the stop is unassigned (#30 feedback). */
  repName: string | null;
}

/**
 * Per-store-account aggregate for the Per-Account view (Issue #3):
 * stop history, total drops, and last-visit date.
 */
export interface StoreAccountAggregate {
  storeAccount: string;
  storeAddress: string;
  /** Most recent stop's phone — used to request a new delivery for the account (#30). */
  storePhone: string;
  totalStops: number;
  totalDrops: number;
  lastVisit: string | null;
  history: StoreHistoryStop[];
}
