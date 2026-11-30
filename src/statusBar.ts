import * as vscode from "vscode";
import { effectiveReset, formatPercent, formatShortReset, periodLabel, usageBrief } from "./format";
import type { AccountMeta } from "./types";

export class StatusBarController {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    this.item.command = "cursorAccountManager.accounts.focus";
    this.item.show();
  }

  update(email: string | undefined, account: AccountMeta | undefined, lowPercent: number): void {
    if (!email && !account) {
      this.item.text = "$(account) 未登录";
      this.item.tooltip = "当前 Cursor 没有登录会话";
      this.item.backgroundColor = undefined;
      return;
    }
    const label = account?.label || email || "当前账号";
    const usage = account?.usage;
    const percent = usage?.percentUsed;
    const saved = account ? "" : " · 未保存";
    const quota = usage?.percentUsed != null ? `${Math.round(usage.percentUsed)}%` : usage ? formatPercent(usage.percentUsed) : "未刷新";
    const reset = formatShortReset(effectiveReset(usage));
    this.item.text = `$(account) ${label}${saved} · ${quota}${reset ? ` · ${reset}` : ""}`;
    const lines = [
      account?.email || email || "",
      usage?.planName || account?.membershipType || "",
      periodLabel(usage?.usagePeriod),
      usageBrief(usage),
      usage?.displayMessage || "",
    ].filter(Boolean);
    this.item.tooltip = lines.join("\n");
    const resetAt = effectiveReset(usage);
    const resetSoon = resetAt != null && resetAt - Date.now() <= 24 * 60 * 60 * 1000;
    const low = percent != null && percent >= lowPercent;
    this.item.backgroundColor = low || resetSoon ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
  }

  dispose(): void {
    this.item.dispose();
  }
}
