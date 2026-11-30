import type { UsageSnapshot } from "./types";

export function formatTokens(value: number | undefined): string {
  if (value == null || !Number.isFinite(value)) {
    return "—";
  }
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(1)}k`;
  }
  return String(Math.round(value));
}

export function formatMoneyFromCents(cents: number | undefined): string {
  if (cents == null || !Number.isFinite(cents)) {
    return "—";
  }
  return `$${(cents / 100).toFixed(2)}`;
}

export function formatPercent(value: number | undefined): string {
  if (value == null || !Number.isFinite(value)) {
    return "用量未知";
  }
  return `已用 ${Math.round(value)}%`;
}

export function effectiveReset(usage: UsageSnapshot | undefined): number | undefined {
  if (!usage) {
    return undefined;
  }
  return usage.resetAt ?? usage.manualResetAt;
}

export function formatReset(resetAt: number | undefined, now = Date.now()): string {
  if (resetAt == null || !Number.isFinite(resetAt)) {
    return "重置日未知";
  }
  const when = new Date(resetAt).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Shanghai",
  });
  const diff = resetAt - now;
  if (diff <= 0) {
    return `已到重置时间（${when}）`;
  }
  const hours = diff / 3_600_000;
  if (hours < 48) {
    return `${Math.max(1, Math.ceil(hours))} 小时后重置（${when}）`;
  }
  return `${Math.ceil(hours / 24)} 天后重置（${when}）`;
}

export function periodLabel(period: UsageSnapshot["usagePeriod"]): string {
  if (period === "weekly") {
    return "每周重置";
  }
  if (period === "monthly") {
    return "每月重置";
  }
  return "";
}

export function quotaText(usage: UsageSnapshot | undefined): string {
  if (!usage || usage.error) {
    return usage?.error ? "刷新失败" : "未刷新";
  }
  if (usage.limitCents != null && usage.remainingCents != null) {
    return `剩余 ${formatMoneyFromCents(usage.remainingCents)} / ${formatMoneyFromCents(usage.limitCents)}`;
  }
  return formatPercent(usage.percentUsed);
}

export function tokenTotal(usage: UsageSnapshot | undefined): number | undefined {
  if (!usage) {
    return undefined;
  }
  const parts = [usage.inputTokens, usage.outputTokens, usage.cacheReadTokens, usage.cacheWriteTokens];
  if (parts.every((part) => part == null)) {
    return undefined;
  }
  return parts.reduce<number>((sum, part) => sum + (part ?? 0), 0);
}

export function formatShortReset(resetAt: number | undefined, now = Date.now()): string {
  if (resetAt == null || !Number.isFinite(resetAt)) {
    return "";
  }
  const diff = resetAt - now;
  if (diff <= 0) {
    return "已到重置时间";
  }
  const hours = diff / 3_600_000;
  if (hours < 48) {
    return `${Math.max(1, Math.ceil(hours))} 小时后`;
  }
  return `${Math.ceil(hours / 24)} 天后`;
}

export function formatFetchedAt(iso: string | undefined): string {
  if (!iso) {
    return "未刷新";
  }
  const stamp = Date.parse(iso);
  if (!Number.isFinite(stamp)) {
    return "未刷新";
  }
  return new Date(stamp).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Shanghai",
  });
}

export interface AccountCardModel {
  id: string;
  label: string;
  email: string;
  plan: string;
  isCurrent: boolean;
  percent: number | null;
  percentLabel: string;
  quota: string;
  reset: string;
  period: string;
  tokens: string | null;
  error: string | null;
  fetched: string;
  level: "ok" | "warn" | "full" | "unknown";
}

export function toAccountCards(accounts: Array<{ id: string; label: string; email: string; membershipType?: string; usage?: UsageSnapshot }>, currentEmail: string, lowPercent: number, now = Date.now()): AccountCardModel[] {
  const current = currentEmail.trim().toLowerCase();
  return [...accounts]
    .sort((a, b) => {
      const aCurrent = a.email.toLowerCase() === current ? 0 : 1;
      const bCurrent = b.email.toLowerCase() === current ? 0 : 1;
      if (aCurrent !== bCurrent) {
        return aCurrent - bCurrent;
      }
      const aReset = effectiveReset(a.usage) ?? Number.MAX_SAFE_INTEGER;
      const bReset = effectiveReset(b.usage) ?? Number.MAX_SAFE_INTEGER;
      return aReset - bReset || a.label.localeCompare(b.label, "zh-CN");
    })
    .map((account) => {
      const usage = account.usage;
      const percent = usage?.percentUsed;
      const finite = percent != null && Number.isFinite(percent);
      let level: AccountCardModel["level"] = "unknown";
      if (finite && percent >= 100) {
        level = "full";
      } else if (finite && percent >= lowPercent) {
        level = "warn";
      } else if (finite) {
        level = "ok";
      }
      const tokens = tokenTotal(usage);
      return {
        id: account.id,
        label: account.label,
        email: account.email,
        plan: usage?.planName || account.membershipType || "套餐未知",
        isCurrent: account.email.toLowerCase() === current,
        percent: finite ? percent : null,
        percentLabel: finite ? `${Math.round(percent)}%` : "—",
        quota: usage?.limitCents != null && usage.remainingCents != null ? quotaText(usage) : "",
        reset: formatReset(effectiveReset(usage), now),
        period: periodLabel(usage?.usagePeriod),
        tokens: tokens == null ? null : `Token ${formatTokens(tokens)}`,
        error: usage?.error || null,
        fetched: formatFetchedAt(usage?.fetchedAt),
        level,
      };
    });
}

export function usageBrief(usage: UsageSnapshot | undefined, now = Date.now()): string {
  const bits = [quotaText(usage), formatReset(effectiveReset(usage), now)];
  const tokens = tokenTotal(usage);
  if (tokens != null) {
    bits.splice(1, 0, `token ${formatTokens(tokens)}`);
  }
  return bits.join(" · ");
}

export function shanghaiDay(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
}

export function parseManualReset(input: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!match) {
    return undefined;
  }
  const stamp = Date.parse(`${match[1]}-${match[2]}-${match[3]}T00:00:00+08:00`);
  return Number.isFinite(stamp) ? stamp : undefined;
}

export function detailText(account: {
  label: string;
  email: string;
  displayName?: string;
  membershipType?: string;
  subscriptionStatus?: string;
  usage?: UsageSnapshot;
  updatedAt?: string;
}): string {
  const usage = account.usage;
  const lines = [
    account.label,
    account.displayName && account.displayName !== account.label ? `显示名：${account.displayName}` : "",
    `邮箱：${account.email}`,
    `套餐：${[usage?.planName, account.membershipType, account.subscriptionStatus].filter(Boolean).join(" · ") || "未知"}`,
    `额度：${quotaText(usage)}`,
    usage?.autoPercentUsed != null ? `自动模型：${formatPercent(usage.autoPercentUsed)}` : "",
    usage?.apiPercentUsed != null ? `指定模型：${formatPercent(usage.apiPercentUsed)}` : "",
    usage?.limitCents != null ? `周期花费：${formatMoneyFromCents(usage.totalSpendCents)} / ${formatMoneyFromCents(usage.limitCents)}` : "",
    `重置：${[periodLabel(usage?.usagePeriod), formatReset(effectiveReset(usage))].filter(Boolean).join(" · ")}`,
    usage?.manualResetAt ? `手动重置日：${formatReset(usage.manualResetAt)}` : "",
    tokenLine(usage),
    usage?.displayMessage ? `说明：${usage.displayMessage}` : "",
    usage?.fetchedAt ? `上次刷新：${usage.fetchedAt}` : "还没有刷新过用量",
    usage?.error ? `错误：${usage.error}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

function tokenLine(usage: UsageSnapshot | undefined): string {
  const hasTokens = [usage?.inputTokens, usage?.outputTokens, usage?.cacheReadTokens, usage?.cacheWriteTokens].some((value) => value != null);
  if (!hasTokens) {
    return "Token：本周期接口没有返回分模型 token 明细";
  }
  return `Token：输入 ${formatTokens(usage?.inputTokens)} · 输出 ${formatTokens(usage?.outputTokens)} · 缓存读 ${formatTokens(usage?.cacheReadTokens)} · 缓存写 ${formatTokens(usage?.cacheWriteTokens)}`;
}

export function displayNameFromProfile(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw) as { displayName?: string };
    return parsed.displayName?.trim() || undefined;
  } catch {
    return undefined;
  }
}
