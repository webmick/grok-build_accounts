export type { SessionEntries } from "./authKeys";

export interface UsageSnapshot {
  planName?: string;
  membershipType?: string;
  subscriptionStatus?: string;
  percentUsed?: number;
  autoPercentUsed?: number;
  apiPercentUsed?: number;
  remainingCents?: number;
  limitCents?: number;
  totalSpendCents?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  displayMessage?: string;
  cycleStart?: number;
  resetAt?: number;
  manualResetAt?: number;
  usagePeriod?: "weekly" | "monthly" | "unknown";
  fetchedAt?: string;
  error?: string;
}

export interface AccountMeta {
  id: string;
  label: string;
  email: string;
  displayName?: string;
  membershipType?: string;
  subscriptionStatus?: string;
  createdAt: string;
  updatedAt: string;
  usage?: UsageSnapshot;
  alertDay?: {
    usage?: string;
    reset?: string;
  };
}

export interface PendingSwitch {
  accountId: string;
  email: string;
  attempts: number;
}

export interface BackupInfo {
  id: string;
  createdAt: string;
  email?: string;
  label?: string;
}
