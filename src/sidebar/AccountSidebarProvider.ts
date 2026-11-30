import * as vscode from "vscode";
import { toAccountCards, type AccountCardModel } from "../format";
import type { AccountMeta } from "../types";

export class AccountSidebarProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private accounts: AccountMeta[] = [];
  private currentEmail = "";
  private lowPercent = 80;

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.onDidReceiveMessage((message: { command?: string; id?: string }) => {
      void this.handleMessage(message);
    });
    this.paint();
  }

  setAccounts(accounts: AccountMeta[], currentEmail: string, lowPercent: number): void {
    this.accounts = accounts;
    this.currentEmail = currentEmail;
    this.lowPercent = lowPercent;
    this.paint();
  }

  private async handleMessage(message: { command?: string; id?: string }): Promise<void> {
    const id = message.id;
    switch (message.command) {
      case "add":
        await vscode.commands.executeCommand("cursorAccountManager.addNewAccount");
        break;
      case "refreshAll":
        await vscode.commands.executeCommand("cursorAccountManager.refreshUsage");
        break;
      case "switch":
        if (id) {
          await vscode.commands.executeCommand("cursorAccountManager.switchTo", id);
        }
        break;
      case "refresh":
        if (id) {
          await vscode.commands.executeCommand("cursorAccountManager.refreshAccount", id);
        }
        break;
      case "rename":
        if (id) {
          await vscode.commands.executeCommand("cursorAccountManager.renameAccount", id);
        }
        break;
      case "reset":
        if (id) {
          await vscode.commands.executeCommand("cursorAccountManager.setResetDate", id);
        }
        break;
      case "update":
        if (id) {
          await vscode.commands.executeCommand("cursorAccountManager.updateSession", id);
        }
        break;
      case "remove":
        if (id) {
          await vscode.commands.executeCommand("cursorAccountManager.removeAccount", id);
        }
        break;
      default:
        break;
    }
  }

  private paint(): void {
    if (!this.view) {
      return;
    }
    const cards = toAccountCards(this.accounts, this.currentEmail, this.lowPercent);
    this.view.webview.html = renderSidebarHtml(cards);
  }
}

function renderSidebarHtml(cards: AccountCardModel[]): string {
  const nonce = String(Date.now());
  const body = cards.length ? cards.map(renderCard).join("") : renderEmpty();
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<style>
  body { margin: 0; padding: 10px; color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: 12px; }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .card { position: relative; border: 1px solid var(--vscode-widget-border, rgba(127,127,127,.35)); border-radius: 8px; padding: 10px; background: var(--vscode-editor-background, transparent); }
  .card.current { border-color: var(--vscode-focusBorder); }
  .head, .row, .actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .name { font-size: 13px; font-weight: 600; }
  .badge { font-size: 11px; padding: 1px 6px; border-radius: 99px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .email { margin-top: 4px; color: var(--vscode-descriptionForeground); word-break: break-all; }
  .meta { margin-top: 6px; color: var(--vscode-descriptionForeground); }
  .usage { margin-top: 8px; }
  .usage strong { font-size: 18px; font-weight: 650; }
  .track { margin-top: 6px; height: 6px; border-radius: 99px; background: var(--vscode-input-background, rgba(127,127,127,.25)); overflow: hidden; }
  .fill { height: 100%; border-radius: 99px; }
  .fill.ok { background: var(--vscode-charts-green, #3fb950); }
  .fill.warn { background: var(--vscode-charts-yellow, #d29922); }
  .fill.full { background: var(--vscode-charts-red, #f85149); }
  .fill.unknown { width: 0; }
  .reset { margin-top: 8px; }
  .sub { margin-top: 4px; color: var(--vscode-descriptionForeground); }
  .error { margin-top: 6px; color: var(--vscode-errorForeground, #f85149); }
  .actions { position: relative; margin-top: 10px; justify-content: flex-start; }
  button, summary { font: inherit; font-size: 12px; border: 0; border-radius: 4px; padding: 4px 8px; cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  details.more { position: relative; margin-left: auto; }
  summary { list-style: none; }
  summary::-webkit-details-marker { display: none; }
  .menu { position: absolute; right: 0; top: calc(100% + 4px); z-index: 5; min-width: 132px; padding: 4px; border-radius: 6px; background: var(--vscode-menu-background, var(--vscode-editor-background)); border: 1px solid var(--vscode-menu-border, var(--vscode-widget-border)); box-shadow: 0 8px 24px rgba(0,0,0,.28); }
  .menu::before { content: ""; position: absolute; left: 0; right: 0; top: -8px; height: 8px; }
  .menu button { display: block; width: 100%; text-align: left; background: transparent; color: var(--vscode-menu-foreground, var(--vscode-foreground)); border-radius: 4px; }
  .menu button:hover { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-menu-selectionForeground, var(--vscode-foreground)); }
  .menu button.danger { color: var(--vscode-errorForeground, #f85149); }
  .empty { padding: 12px 4px; line-height: 1.6; color: var(--vscode-descriptionForeground); }
  .empty button { margin-top: 8px; }
</style>
</head>
<body>
  <div class="list">${body}</div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.querySelectorAll("details.more").forEach((menu) => {
      menu.addEventListener("mouseenter", () => menu.setAttribute("open", ""));
      menu.addEventListener("mouseleave", () => menu.removeAttribute("open"));
      menu.querySelector("summary")?.addEventListener("click", (event) => event.preventDefault());
    });
    document.body.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-command]") : null;
      if (target) {
        const menu = target.closest("details");
        if (menu) menu.removeAttribute("open");
        vscode.postMessage({ command: target.getAttribute("data-command"), id: target.getAttribute("data-id") || "" });
      }
    });
  </script>
</body>
</html>`;
}

function renderCard(card: AccountCardModel): string {
  const width = card.percent == null ? 0 : Math.max(0, Math.min(100, card.percent));
  const plan = [card.plan, card.period].filter(Boolean).join(" · ");
  const switchButton = card.isCurrent ? "" : `<button class="primary" data-command="switch" data-id="${esc(card.id)}">切换</button>`;
  return `<article class="card${card.isCurrent ? " current" : ""}">
    <div class="head">
      <div class="name">${esc(card.label)}</div>
      ${card.isCurrent ? '<span class="badge">当前</span>' : ""}
    </div>
    <div class="email">${esc(card.email)}</div>
    <div class="meta">${esc(plan)}</div>
    <div class="usage">
      <div class="row"><span>已用</span><strong>${esc(card.percentLabel)}</strong></div>
      <div class="track"><div class="fill ${card.level}" style="width:${width}%"></div></div>
      ${card.quota ? `<div class="sub">${esc(card.quota)}</div>` : ""}
    </div>
    <div class="reset">${esc(card.reset)}</div>
    ${card.tokens ? `<div class="sub">${esc(card.tokens)}</div>` : ""}
    <div class="sub">刷新于 ${esc(card.fetched)}</div>
    ${card.error ? `<div class="error">${esc(card.error)}</div>` : ""}
    <div class="actions">
      ${switchButton}
      <button data-command="refresh" data-id="${esc(card.id)}">刷新</button>
      <details class="more">
        <summary>更多</summary>
        <div class="menu">
          <button data-command="rename" data-id="${esc(card.id)}">重命名</button>
          <button data-command="reset" data-id="${esc(card.id)}">设置重置日</button>
          <button data-command="update" data-id="${esc(card.id)}">更新会话</button>
          <button class="danger" data-command="remove" data-id="${esc(card.id)}">删除</button>
        </div>
      </details>
    </div>
  </article>`;
}

function renderEmpty(): string {
  return `<div class="empty">还没有保存的账号。<br />新增时会另开一个窗口登录，当前窗口不用退出。<br /><button class="primary" data-command="add">新增账号</button></div>`;
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}
