import * as vscode from "vscode";
import { toAccountCards, type AccountCardModel } from "../format";
import type { AccountMeta } from "../types";

export class AccountSidebarProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private accounts: AccountMeta[] = [];
  private currentEmail = "";
  private lowPercent = 80;
  private loaded = false;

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
    this.loaded = true;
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
      case "openCursor":
        await vscode.commands.executeCommand("cursorAccountManager.openCursorAccount", id);
        break;
      default:
        break;
    }
  }

  private paint(): void {
    if (!this.view) {
      return;
    }
    const cards = this.loaded ? toAccountCards(this.accounts, this.currentEmail, this.lowPercent) : [];
    this.view.webview.html = renderSidebarHtml(cards, this.currentEmail, this.author, this.loaded);
  }
}

function renderSidebarHtml(cards: AccountCardModel[], currentEmail: string, author: string, loaded: boolean): string {
  const nonce = String(Date.now());
  const body = !loaded ? renderLoading() : cards.length ? cards.map(renderCard).join("") : renderEmpty(currentEmail, author);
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
  .head, .row { display: flex; align-items: center; gap: 8px; }
  .head { justify-content: space-between; }
  .name { min-width: 0; flex: 1; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .badge {
    flex: 0 0 auto;
    font: inherit; font-size: 11px; font-weight: 700; letter-spacing: .04em;
    padding: 2px 8px; border-radius: 999px; border: 0; cursor: default;
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
  }
  .switch {
    flex: 0 0 auto;
    display: inline-flex; align-items: center; gap: 4px;
    font: inherit; font-size: 12px; font-weight: 600;
    padding: 0; border: 0; border-radius: 0;
    background: transparent; cursor: pointer;
    color: var(--vscode-textLink-foreground, var(--vscode-foreground));
  }
  .switch svg { width: 12px; height: 12px; flex: 0 0 auto; }
  .switch:hover { text-decoration: underline; filter: none; }
  .email { margin-top: 4px; color: var(--vscode-descriptionForeground); word-break: break-all; }
  .meta { margin-top: 6px; color: var(--vscode-descriptionForeground); }
  .usage { margin-top: 8px; }
  .usage .row { justify-content: space-between; }
  .percent {
    margin: 0; padding: 0; border: 0; background: transparent;
    color: inherit; font: inherit; cursor: pointer;
  }
  .percent strong { font-size: 18px; font-weight: 650; }
  .percent:hover strong { color: var(--vscode-textLink-foreground, var(--vscode-button-background)); }
  .percent:hover { filter: none; }
  .track {
    margin-top: 6px; height: 6px; border-radius: 99px; overflow: hidden;
    background: color-mix(in srgb, var(--vscode-foreground) 18%, transparent);
  }
  .fill { height: 100%; border-radius: 99px; }
  .fill.ok { background: var(--vscode-charts-green, #3fb950); }
  .fill.warn { background: var(--vscode-charts-yellow, #d29922); }
  .fill.full { background: var(--vscode-charts-red, #f85149); }
  .fill.unknown { width: 0; }
  .foot {
    display: flex; flex-wrap: wrap; align-items: baseline;
    margin-top: 8px; row-gap: 4px;
  }
  .foot .reset { margin: 0; }
  .foot .spacer { flex: 1 1 12px; min-width: 12px; height: 0; }
  .foot .fetched { margin: 0; color: var(--vscode-descriptionForeground); }
  .sub { margin-top: 4px; color: var(--vscode-descriptionForeground); }
  .error { margin-top: 6px; color: var(--vscode-errorForeground, #f85149); }
  .actions {
    display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
    margin-top: 10px;
  }
  button {
    font: inherit; font-size: 12px; border: 0; border-radius: 4px;
    padding: 4px 8px; cursor: pointer;
    background: var(--vscode-button-secondaryBackground);
    color: var(--vscode-button-secondaryForeground);
  }
  button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button.danger {
    background: color-mix(in srgb, var(--vscode-errorForeground, #f85149) 14%, transparent);
    color: var(--vscode-errorForeground, #f85149);
  }
  button:hover { filter: brightness(1.08); }
  button:active { transform: translateY(1px); }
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
  .loading {
    display: flex; align-items: center; gap: 12px;
    padding: 16px 12px;
    border-radius: 10px;
    border: 1px solid var(--vscode-widget-border, rgba(127,127,127,.28));
  }
  .spin {
    width: 16px; height: 16px; flex: 0 0 auto;
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, var(--vscode-foreground) 20%, transparent);
    border-top-color: var(--vscode-button-background);
    animation: spin .8s linear infinite;
  }
  .loading strong { display: block; font-size: 13px; font-weight: 650; }
  .loading p { margin: 4px 0 0; color: var(--vscode-descriptionForeground); line-height: 1.45; }
  @keyframes spin { to { transform: rotate(360deg); } }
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
    document.body.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-command]") : null;
      if (target) {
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
  const lead = card.isCurrent
    ? '<span class="badge">当前</span>'
    : `<button class="switch" data-command="switch" data-id="${esc(card.id)}" type="button"><svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5.5 3.5 2.5 6.5l3 3M10.5 12.5l3-3-3-3M3 6.5h8.5M13 9.5H4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>切换</button>`;
  return `<article class="card${card.isCurrent ? " current" : ""}">
    <div class="head">
      <div class="name">${esc(card.label)}</div>
      ${lead}
    </div>
    <div class="email">${esc(card.email)}</div>
    <div class="meta">${esc(plan)}</div>
    <div class="usage">
      <div class="row">
        <span>已用</span>
        <button class="percent" data-command="openCursor" data-id="${esc(card.id)}" type="button" title="打开 Cursor 面板">
          <strong>${esc(card.percentLabel)}</strong>
        </button>
      </div>
      <div class="track"><div class="fill ${card.level}" style="width:${width}%"></div></div>
      ${card.quota ? `<div class="sub">${esc(card.quota)}</div>` : ""}
    </div>
    <div class="foot">
      <span class="reset">${esc(card.reset)}</span>
      <span class="spacer" aria-hidden="true"></span>
      <span class="fetched">刷新于 ${esc(card.fetched)}</span>
    </div>
    ${card.tokens ? `<div class="sub">${esc(card.tokens)}</div>` : ""}
    ${card.error ? `<div class="error">${esc(card.error)}</div>` : ""}
    <div class="actions">
      <button data-command="refresh" data-id="${esc(card.id)}" type="button">刷新</button>
      <button data-command="rename" data-id="${esc(card.id)}" type="button">重命名</button>
      <button data-command="reset" data-id="${esc(card.id)}" type="button">重置日</button>
      ${card.error && card.error.includes("过期") ? `<button class="primary" data-command="update" data-id="${esc(card.id)}" type="button">更新会话</button>` : ""}
      <button class="danger" data-command="remove" data-id="${esc(card.id)}" type="button">删除</button>
    </div>
  </article>`;
}

function renderLoading(): string {
  return `<section class="loading">
    <span class="spin" aria-hidden="true"></span>
    <div>
      <strong>正在读取账号</strong>
      <p>登录和用量马上就好。</p>
    </div>
  </section>`;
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
        <svg viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M3.5 18.8c0 .66.54 1.2 1.2 1.2h14.6c.66 0 1.2-.54 1.2-1.2V10.4c0-3.55-2.55-6-5.45-6-1.35 0-2.5.55-3.05 1.45C11.45 4.95 10.3 4.4 8.95 4.4 6.05 4.4 3.5 6.85 3.5 10.4v8.4Z"/></svg>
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
