import { effectiveReset, shanghaiDay } from "./format";
import type { AccountMeta } from "./types";

export function pendingAlerts(
  account: AccountMeta,
  lowUsagePercent: number,
  resetWarningHours: number,
  now = Date.now()
): Array<"usage" | "reset"> {
  const day = shanghaiDay(new Date(now));
  const kinds: Array<"usage" | "reset"> = [];
  const percent = account.usage?.percentUsed;
  if (percent != null && percent >= lowUsagePercent && account.alertDay?.usage !== day) {
    kinds.push("usage");
  }
  const resetAt = effectiveReset(account.usage);
  const within = resetAt != null && resetAt > now && resetAt - now <= resetWarningHours * 3_600_000;
  if (within && account.alertDay?.reset !== day) {
    kinds.push("reset");
  }
  return kinds;
}
