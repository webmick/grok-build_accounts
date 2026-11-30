import * as vscode from "vscode";
import { effectiveReset, formatPercent, formatShortReset, periodLabel, usageBrief } from "./format";
import type { AccountMeta } from "./types";

export class StatusBarController {
  private readonly item: vscode.StatusBarItem;
  private email = "";
  private account: AccountMeta | undefined;
  private lowPercent = 80;
  private phase: "boot" | "refresh" | "ready" = "boot";

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    this.item.command = "cursorAccountManager.accounts.focus";
    this.item.show();
    this.paint();
  }

  /** 启动或刷新用量时先给出明确的加载文案，避免只闪一个名字。 */
  setPhase(phase: "boot" | "refresh" | "ready"): void {
    this.phase = phase;
    this.paint();
  }

  update(email: string | undefined, account: AccountMeta | undefined, lowPercent: number): void {
    this.email = email || "";
    this.account = account;
    this.lowPercent = lowPercent;
    this.paint();
  }

  private paint(): void {
    if (this.phase !== "ready") {
      const label = this.account?.label || this.email;
      const hint = this.phase === "refresh" ? "正在刷新用量" : "正在读取账号";
      this.item.text = label ? `$(loading~spin) ${label} · ${hint}` : `$(loading~spin) ${hint}`;
      this.item.tooltip = "正在读取本机登录和用量";
      this.item.backgroundColor = undefined;
      return;
    }
    const email = this.email;
    const account = this.account;
    const lowPercent = this.lowPercent;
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
