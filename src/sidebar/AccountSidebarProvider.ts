import * as vscode from "vscode";
import { toAccountCards, type AccountCardModel } from "../format";
import type { AccountMeta } from "../types";

export class AccountSidebarProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private accounts: AccountMeta[] = [];
  private currentEmail = "";
  private lowPercent = 80;

  constructor(private readonly author: string) {}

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
      case "addCurrent":
        await vscode.commands.executeCommand("cursorAccountManager.addAccount");
        break;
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
    this.view.webview.html = renderSidebarHtml(cards, this.currentEmail, this.author);
  }
}

function renderSidebarHtml(cards: AccountCardModel[], currentEmail: string, author: string): string {
  const nonce = String(Date.now());
  const body = cards.length ? cards.map(renderCard).join("") : renderEmpty(currentEmail, author);
  const footer = `<footer class="brand">会话仅保存在本机，请勿外传 — ${esc(author)}</footer>`;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<style>
  body { margin: 0; padding: 10px; color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: 12px; }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .card { position: relative; border: 1px solid var(--vscode-widget-border, rgba(127,127,127,.35)); border-radius: 8px; padding: 10px; background: var(--vscode-editor-background, transparent); }
  .head, .row, .actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .name { font-size: 13px; font-weight: 600; }
  .badge {
    font-size: 11px; font-weight: 700; letter-spacing: .04em;
    padding: 2px 8px; border-radius: 999px;
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
  }
  .email { margin-top: 4px; color: var(--vscode-descriptionForeground); word-break: break-all; }
  .meta { margin-top: 6px; color: var(--vscode-descriptionForeground); }
  .usage { margin-top: 8px; }
  .usage strong { font-size: 18px; font-weight: 650; }
  .track {
    margin-top: 6px; height: 6px; border-radius: 99px; overflow: hidden;
    background: color-mix(in srgb, var(--vscode-foreground) 18%, transparent);
  }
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
  button:hover { filter: brightness(1.08); }
  button:active { transform: translateY(1px); }
  details.more { position: relative; margin-left: auto; }
  summary { list-style: none; }
  summary::-webkit-details-marker { display: none; }
  .menu { position: absolute; right: 0; top: calc(100% + 4px); z-index: 5; min-width: 132px; padding: 4px; border-radius: 6px; background: var(--vscode-menu-background, var(--vscode-editor-background)); border: 1px solid var(--vscode-menu-border, var(--vscode-widget-border)); box-shadow: 0 8px 24px rgba(0,0,0,.28); }
  .menu::before { content: ""; position: absolute; left: 0; right: 0; top: -8px; height: 8px; }
  .menu button { display: block; width: 100%; text-align: left; background: transparent; color: var(--vscode-menu-foreground, var(--vscode-foreground)); border-radius: 4px; }
  .menu button:hover { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-menu-selectionForeground, var(--vscode-foreground)); filter: none; }
  .menu button.danger { color: var(--vscode-errorForeground, #f85149); }
  .empty {
    display: flex; flex-direction: column; gap: 14px;
    padding: 18px 12px 14px;
    border-radius: 10px;
    border: 1px solid var(--vscode-widget-border, rgba(127,127,127,.28));
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--vscode-button-background) 10%, transparent), transparent 42%),
      var(--vscode-sideBar-background, var(--vscode-editor-background, transparent));
    animation: emptyIn .28s ease-out;
  }
  .empty-hero {
    display: flex; align-items: center; gap: 12px;
  }
  .empty-mark {
    flex: 0 0 auto;
    width: 40px; height: 40px; border-radius: 10px;
    display: grid; place-items: center;
    background: color-mix(in srgb, var(--vscode-button-background) 22%, transparent);
    color: var(--vscode-button-background);
  }
  .empty-mark svg { width: 20px; height: 20px; display: block; }
  .empty-heading { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .empty-title { margin: 0; font-size: 14px; font-weight: 650; color: var(--vscode-foreground); letter-spacing: .01em; }
  .empty-copy { margin: 0; line-height: 1.55; color: var(--vscode-descriptionForeground); }
  .empty-session {
    display: flex; flex-direction: column; gap: 4px;
    padding: 10px 10px;
    border-radius: 8px;
    background: var(--vscode-input-background, rgba(127,127,127,.12));
  }
  .empty-session .label { font-size: 11px; color: var(--vscode-descriptionForeground); }
  .empty-session .value { font-size: 12px; font-weight: 600; word-break: break-all; color: var(--vscode-foreground); }
  .empty-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 2px; }
  .empty-actions button {
    width: 100%; box-sizing: border-box;
    padding: 8px 10px; border-radius: 6px; text-align: center; font-weight: 600;
  }
  .empty-actions button.ghost {
    background: transparent;
    color: var(--vscode-foreground);
    border: 1px solid var(--vscode-widget-border, rgba(127,127,127,.35));
    font-weight: 500;
  }
  .empty-hint { margin: 0; font-size: 11px; line-height: 1.45; color: var(--vscode-descriptionForeground); }
  .empty-divider {
    display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px;
    color: var(--vscode-descriptionForeground); font-size: 11px;
  }
  .empty-divider::before, .empty-divider::after {
    content: ""; height: 1px; background: var(--vscode-widget-border, rgba(127,127,127,.35));
  }
  .empty-author {
    margin: 2px 0 0;
    font-size: 11px;
    letter-spacing: .04em;
    color: var(--vscode-descriptionForeground);
  }
  .brand {
    margin-top: 12px;
    padding: 0 2px;
    font-size: 11px;
    color: var(--vscode-descriptionForeground);
    opacity: .85;
  }
  @keyframes emptyIn {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
</style>
</head>
<body>
  <div class="list">${body}</div>
  ${cards.length ? footer : ""}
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

function renderEmpty(currentEmail: string, author: string): string {
  const signedIn = Boolean(currentEmail.trim());
  const session = signedIn
    ? `<div class="empty-session"><span class="label">当前已登录</span><span class="value">${esc(currentEmail)}</span></div>`
    : `<p class="empty-copy">当前窗口还没有登录。可以另开窗口登录要保存的账号。</p>`;
  const primary = signedIn
    ? `<button class="primary" data-command="addCurrent">添加当前账号</button>`
    : `<button class="primary" data-command="add">新增账号</button>`;
  const secondary = signedIn
    ? `<div class="empty-divider">或</div>
       <button class="ghost" data-command="add">新增其它账号</button>
       <p class="empty-hint">另开独立窗口登录，不会退出当前账号。</p>`
    : `<p class="empty-hint">登录完成后回到这里点「已登录」即可保存。</p>`;
  return `<section class="empty">
    <div class="empty-hero">
      <div class="empty-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none"><path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z" fill="currentColor"/></svg>
      </div>
      <div class="empty-heading">
        <h2 class="empty-title">开始管理账号</h2>
        <p class="empty-author">作者 ${esc(author)}</p>
      </div>
    </div>
    <p class="empty-copy">把常用登录保存在本机，之后一键切换，并查看用量与重置时间。</p>
    ${session}
    <div class="empty-actions">
      ${primary}
      ${secondary}
    </div>
  </section>`;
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
