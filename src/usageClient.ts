import type { UsageSnapshot } from "./types";

const API = "https://api2.cursor.sh";
const CLIENT_ID = "KbZUR41cY7W6zRSdpSUJ7I7mLYBKOCmB";

export interface UsageFetchResult {
  usage: UsageSnapshot;
  accessToken: string;
  refreshToken?: string;
  refreshed: boolean;
}

interface RpcResult {
  status: number;
  json: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

export function parseUsage(periodBody: unknown, planBody: unknown, aggregatedBody: unknown, stripeBody: unknown): UsageSnapshot {
  const period = asRecord(periodBody) ?? {};
  const planUsage = asRecord(period.planUsage) ?? {};
  const planWrap = asRecord(planBody) ?? {};
  const planInfo = asRecord(planWrap.planInfo) ?? {};
  const stripe = asRecord(stripeBody) ?? {};
  const aggregated = asRecord(aggregatedBody) ?? {};

  const usage: UsageSnapshot = {
    planName: typeof planInfo.planName === "string" ? planInfo.planName : undefined,
    membershipType: typeof stripe.membershipType === "string" ? stripe.membershipType : undefined,
    subscriptionStatus: typeof stripe.subscriptionStatus === "string" ? stripe.subscriptionStatus : undefined,
    percentUsed: asNumber(planUsage.totalPercentUsed),
    autoPercentUsed: asNumber(planUsage.autoPercentUsed),
    apiPercentUsed: asNumber(planUsage.apiPercentUsed),
    remainingCents: asNumber(planUsage.remaining),
    limitCents: asNumber(planUsage.limit),
    totalSpendCents: asNumber(planUsage.totalSpend) ?? asNumber(planUsage.includedSpend),
    displayMessage: typeof period.displayMessage === "string" ? period.displayMessage : undefined,
    cycleStart: asNumber(period.billingCycleStart),
    resetAt: asNumber(planInfo.includedUsageResetsAt) ?? asNumber(period.billingCycleEnd),
    fetchedAt: new Date().toISOString(),
  };

  const periodName = typeof planInfo.includedUsagePeriod === "string" ? planInfo.includedUsagePeriod : "";
  if (periodName.includes("WEEK")) {
    usage.usagePeriod = "weekly";
  } else if (periodName.includes("MONTH")) {
    usage.usagePeriod = "monthly";
  } else if (usage.resetAt && usage.cycleStart) {
    const span = usage.resetAt - usage.cycleStart;
    usage.usagePeriod = span > 0 && span <= 8 * 24 * 60 * 60 * 1000 ? "weekly" : "monthly";
  } else {
    usage.usagePeriod = "unknown";
  }

  if (Array.isArray(aggregated.aggregations)) {
    let input = 0;
    let output = 0;
    let cacheRead = 0;
    let cacheWrite = 0;
    for (const row of aggregated.aggregations) {
      const item = asRecord(row) ?? {};
      input += asNumber(item.inputTokens) ?? 0;
      output += asNumber(item.outputTokens) ?? 0;
      cacheRead += asNumber(item.cacheReadTokens) ?? 0;
      cacheWrite += asNumber(item.cacheWriteTokens) ?? 0;
    }
    usage.inputTokens = asNumber(aggregated.totalInputTokens) ?? input;
    usage.outputTokens = asNumber(aggregated.totalOutputTokens) ?? output;
    usage.cacheReadTokens = asNumber(aggregated.totalCacheReadTokens) ?? cacheRead;
    usage.cacheWriteTokens = asNumber(aggregated.totalCacheWriteTokens) ?? cacheWrite;
  }

  return usage;
}

async function connectPost(accessToken: string, method: string, body: unknown): Promise<RpcResult> {
  const response = await fetch(`${API}/aiserver.v1.DashboardService/${method}`, {
    method: "POST",
    redirect: "manual",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "Connect-Protocol-Version": "1",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = {};
    }
  }
  return { status: response.status, json };
}

async function getStripe(accessToken: string): Promise<RpcResult> {
  const response = await fetch(`${API}/auth/full_stripe_profile`, {
    method: "GET",
    redirect: "manual",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const text = await response.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = {};
    }
  }
  return { status: response.status, json };
}

async function refreshTokens(refreshToken: string): Promise<{ accessToken: string; refreshToken: string } | undefined> {
  const payload = {
    grant_type: "refresh_token",
    client_id: CLIENT_ID,
    refresh_token: refreshToken,
  };
  let response = await fetch(`${API}/oauth/token`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    response = await fetch(`${API}/oauth/token`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(payload),
    });
  }
  if (!response.ok) {
    return undefined;
  }
  const json = (await response.json()) as { access_token?: string; accessToken?: string; refresh_token?: string; refreshToken?: string };
  const accessToken = json.access_token || json.accessToken;
  if (!accessToken) {
    return undefined;
  }
  return {
    accessToken,
    refreshToken: json.refresh_token || json.refreshToken || refreshToken,
  };
}

async function loadBodies(accessToken: string, cycleHint?: number): Promise<{ status: number; period: unknown; plan: unknown; aggregated: unknown; stripe: unknown }> {
  const period = await connectPost(accessToken, "GetCurrentPeriodUsage", {});
  if (period.status === 401 || period.status === 403) {
    return { status: period.status, period: {}, plan: {}, aggregated: {}, stripe: {} };
  }
  const cycleStart = asNumber(asRecord(period.json)?.billingCycleStart) ?? cycleHint ?? Date.now() - 7 * 24 * 60 * 60 * 1000;
  const [plan, aggregated, stripe] = await Promise.all([
    connectPost(accessToken, "GetPlanInfo", {}),
    connectPost(accessToken, "GetAggregatedUsageEvents", {
      teamId: 0,
      userId: 0,
      startDate: cycleStart,
      endDate: Date.now(),
    }),
    getStripe(accessToken),
  ]);
  const status = [period.status, plan.status, aggregated.status, stripe.status].includes(401) ? 401 : period.status;
  return { status, period: period.json, plan: plan.json, aggregated: aggregated.json, stripe: stripe.json };
}

export async function fetchAccountUsage(accessToken: string, refreshToken?: string, cycleHint?: number): Promise<UsageFetchResult> {
  let token = accessToken;
  let nextRefresh = refreshToken;
  let refreshed = false;
  let loaded = await loadBodies(token, cycleHint);
  if ((loaded.status === 401 || loaded.status === 403) && nextRefresh) {
    const rotated = await refreshTokens(nextRefresh);
    if (rotated) {
      token = rotated.accessToken;
      nextRefresh = rotated.refreshToken;
      refreshed = true;
      loaded = await loadBodies(token, cycleHint);
    }
  }
  if (loaded.status === 401 || loaded.status === 403) {
    return {
      usage: {
        fetchedAt: new Date().toISOString(),
        error: "登录已过期，请重新登录后用「更新会话」覆盖这个账号。",
      },
      accessToken: token,
      refreshToken: nextRefresh,
      refreshed,
    };
  }
  if (loaded.status >= 400) {
    return {
      usage: {
        fetchedAt: new Date().toISOString(),
        error: `用量接口暂时不可用（${loaded.status}）。可以先手动填重置日。`,
      },
      accessToken: token,
      refreshToken: nextRefresh,
      refreshed,
    };
  }
  const usage = parseUsage(loaded.period, loaded.plan, loaded.aggregated, loaded.stripe);
  if (usage.percentUsed == null && usage.resetAt == null && usage.planName == null) {
    usage.error = "没有解析到用量。可以先手动填重置日。";
  }
  return { usage, accessToken: token, refreshToken: nextRefresh, refreshed };
}
