import * as path from "path";
import * as vscode from "vscode";
import { AccountStore, cursorStateDbPath, dataRoot } from "./accountStore";
import { importCurrentAccountIfEmpty, openPendingCursorPanel, refreshAll, registerCommands, render, restartCursorToApplySession, syncCurrentSession } from "./commands";
import { findNodeBinary } from "./nodeBin";
import { SessionService } from "./sessionService";
import { AccountSidebarProvider } from "./sidebar/AccountSidebarProvider";
import { StatusBarController } from "./statusBar";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel("Grok Build Accounts");
  context.subscriptions.push(output);
  const configured = vscode.workspace.getConfiguration("grokBuildAccounts").get<string>("nodePath");
  let nodePath: string;
  try {
    nodePath = await findNodeBinary(configured);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    output.appendLine(message);
    void vscode.window.showErrorMessage(message);
    return;
  }

  const store = new AccountStore(dataRoot());
  const workerPath = path.join(context.extensionPath, "out", "sqliteWorker.js");
  const relaunchPath = path.join(context.extensionPath, "out", "relaunch.js");
  const sessions = new SessionService(store, nodePath, workerPath, cursorStateDbPath());
  const appShell = { store, sessions, nodePath, workerPath, relaunchPath };
  try {
    const pending = await sessions.reapplyPending();
    if (pending === "reload") {
      restartCursorToApplySession({
        ...appShell,
        sidebar: undefined as never,
        status: undefined as never,
        output,
      });
      return;
    }
    if (pending === "giveup") {
      void vscode.window.showWarningMessage("切换后的登录没有保住。可以用「Grok Build Accounts: 恢复切换前的会话」，或重新登录后更新会话。");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    output.appendLine(message);
    void vscode.window.showErrorMessage(message);
  }

  const sidebar = new AccountSidebarProvider(resolveAuthor(context));
  const status = new StatusBarController();
  const view = vscode.window.registerWebviewViewProvider("grokBuildAccounts.accounts", sidebar, {
    webviewOptions: { retainContextWhenHidden: true },
  });
  const app = { store, sessions, sidebar, status, output, nodePath, workerPath, relaunchPath };
  context.subscriptions.push(view, status, ...registerCommands(app));

  try {
    await syncCurrentSession(app);
    await importCurrentAccountIfEmpty(app);
    await render(app);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    output.appendLine(message);
    void vscode.window.showErrorMessage(message);
    return;
  }

  const refreshOnStartup = vscode.workspace.getConfiguration("grokBuildAccounts").get<boolean>("refreshOnStartup") ?? true;
  if (refreshOnStartup && store.list().length) {
    status.setPhase("refresh");
    void refreshAll(app, { quiet: true })
      .catch((error: unknown) => {
        output.appendLine(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        status.setPhase("ready");
        void openPendingCursorPanel(app).catch((error: unknown) => {
          output.appendLine(error instanceof Error ? error.message : String(error));
        });
      });
  } else {
    status.setPhase("ready");
    void openPendingCursorPanel(app).catch((error: unknown) => {
      output.appendLine(error instanceof Error ? error.message : String(error));
    });
  }
}

export function deactivate(): void {
  return undefined;
}

function resolveAuthor(context: vscode.ExtensionContext): string {
  const raw = (context.extension.packageJSON as { author?: string | { name?: string } }).author;
  if (typeof raw === "string" && raw.trim()) {
    return raw.trim();
  }
  if (raw && typeof raw === "object" && raw.name?.trim()) {
    return raw.name.trim();
  }
  return "Mick";
}
