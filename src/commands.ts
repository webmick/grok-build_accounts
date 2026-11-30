import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { AccountStore, accountIdForEmail, cursorStateDbPath, dataRoot, pendingSessionPath } from "./accountStore";
import { pendingAlerts } from "./alerts";
import { detailText, displayNameFromProfile, parseManualReset, shanghaiDay } from "./format";
import { closeLoginWindow, findCursorCli, launchLoginWindow, loginStateDbPath, loginWindowIsRunning, removeLoginProfile, type CursorCliHint } from "./loginWindow";
import { startRelaunchJob } from "./relaunch";
import { SessionService } from "./sessionService";
import { AccountSidebarProvider } from "./sidebar/AccountSidebarProvider";
import { StatusBarController } from "./statusBar";
import { sessionEmail } from "./sqliteClient";
import { openAuthToken, sealAuthToken } from "./tokenVault";
import type { AccountMeta, SessionEntries, UsageSnapshot } from "./types";
import { fetchAccountUsage } from "./usageClient";

export interface AppRuntime {
  store: AccountStore;
  sessions: SessionService;
  sidebar: AccountSidebarProvider;
  status: StatusBarController;
  output: vscode.OutputChannel;
  nodePath: string;
  workerPath: string;
  relaunchPath: string;
}

export function registerCommands(app: AppRuntime): vscode.Disposable[] {
  const register = (id: string, handler: (...args: unknown[]) => unknown) =>
    vscode.commands.registerCommand(id, handler);
  return [
    register("cursorAccountManager.addNewAccount", () => addNewAccount(app)),
    register("cursorAccountManager.addAccount", () => addAccount(app)),
    register("cursorAccountManager.switchAccount", () => switchAccount(app)),
    register("cursorAccountManager.switchTo", (arg?: unknown) => switchTo(app, arg)),
    register("cursorAccountManager.removeAccount", (arg?: unknown) => removeAccount(app, arg)),
    register("cursorAccountManager.renameAccount", (arg?: unknown) => renameAccount(app, arg)),
    register("cursorAccountManager.refreshUsage", () => refreshAll(app, { quiet: false })),
    register("cursorAccountManager.refreshAccount", (arg?: unknown) => refreshFromTree(app, arg)),
    register("cursorAccountManager.updateSession", (arg?: unknown) => updateSession(app, arg)),
    register("cursorAccountManager.setResetDate", (arg?: unknown) => setResetDate(app, arg)),
    register("cursorAccountManager.restoreBackup", () => restoreBackup(app)),
    register("cursorAccountManager.showDetails", (arg?: unknown) => showDetails(app, arg)),
    register("cursorAccountManager.openCursorAccount", (arg?: unknown) => openAccountCursorPanel(app, arg)),
  ];
}

export async function openPendingCursorPanel(app: AppRuntime): Promise<void> {
  const accountId = app.store.consumeOpenPanel();
  if (!accountId) {
    return;
  }
  const live = await app.sessions.readLive();
  const meta = app.store.get(accountId);
  if (!meta || sessionEmail(live).toLowerCase() !== meta.email.toLowerCase()) {
    return;
  }
  await openCursorAccountPanel();
}

async function openAccountCursorPanel(app: AppRuntime, arg: unknown): Promise<void> {
  const id = idFrom(arg) ?? (await resolveAccountId(app, undefined));
  if (!id) {
    return;
  }
  const meta = app.store.get(id);
  if (!meta) {
    return;
  }
  const live = await app.sessions.readLive();
  if (sessionEmail(live).toLowerCase() === meta.email.toLowerCase()) {
    await openCursorAccountPanel();
    return;
  }
  const ok = await vscode.window.showWarningMessage(
    `要查看 ${meta.label} 的 Cursor 面板，需要先切换到这个账号。Cursor 会退出并自动重新打开。`,
    { modal: true },
    "切换并打开"
  );
  if (ok !== "切换并打开") {
    return;
  }
  try {
    app.store.markOpenPanel(id);
    await app.sessions.prepareSwitch(id);
    restartCursorToApplySession(app);
  } catch (error) {
    app.output.appendLine(error instanceof Error ? error.message : String(error));
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}

async function openCursorAccountPanel(): Promise<void> {
  const candidates = ["cursorai.action.openAccountSettings", "cursor.openCursorSettings", "aiSettings.action.open"];
  for (const command of candidates) {
    try {
      await vscode.commands.executeCommand(command);
      return;
    } catch {
      // 不同 Cursor 版本命令名可能不同，继续试下一个。
    }
  }
  void vscode.env.openExternal(vscode.Uri.parse("https://cursor.com/settings"));
}

export async function render(app: AppRuntime): Promise<void> {
  const live = await app.sessions.readLive();
  const email = sessionEmail(live);
  const accounts = app.store.list();
  const current = email ? app.store.getByEmail(email) : undefined;
  const low = vscode.workspace.getConfiguration("cursorAccountManager").get<number>("lowUsagePercent") ?? 80;
  app.sidebar.setAccounts(accounts, email, low);
  app.status.update(email, current, low);
}

export async function syncCurrentSession(app: AppRuntime): Promise<void> {
  const live = await app.sessions.readLive();
  const email = sessionEmail(live);
  if (!email || !live["cursorAuth/accessToken"]) {
    return;
  }
  const existing = app.store.getByEmail(email);
  if (!existing) {
    return;
  }
  app.store.upsert({ ...existing, updatedAt: new Date().toISOString(), membershipType: live["cursorAuth/stripeMembershipType"] || existing.membershipType, subscriptionStatus: live["cursorAuth/stripeSubscriptionStatus"] || existing.subscriptionStatus }, live);
}

/** 档案为空时，把当前登录号静默写入本机，避免装完扩展侧栏空白。 */
export async function importCurrentAccountIfEmpty(app: AppRuntime): Promise<boolean> {
  if (app.store.list().length) {
    return false;
  }
  const live = await app.sessions.readLive();
  if (!sessionEmail(live) || !live["cursorAuth/accessToken"]) {
    return false;
  }
  const meta = upsertCapturedSession(app, live);
  try {
    await refreshAccount(app, meta.id);
  } catch (error) {
    app.output.appendLine(error instanceof Error ? error.message : String(error));
  }
  await render(app);
  notify(app);
  void vscode.window.showInformationMessage(`已导入当前账号 ${meta.label}`);
  return true;
}

function cursorCliHint(): CursorCliHint {
  const configuredPath = vscode.workspace.getConfiguration("cursorAccountManager").get<string>("cursorPath");
  return {
    appRoot: vscode.env.appRoot,
    execPath: process.execPath,
    configuredPath: configuredPath || undefined,
  };
}

export async function refreshAll(app: AppRuntime, options: { quiet: boolean }): Promise<void> {
  const accounts = app.store.list();
  if (!accounts.length) {
    if (!options.quiet) {
      void vscode.window.showInformationMessage("还没有保存的账号。");
    }
    return;
  }
  const run = async () => {
    const errors: string[] = [];
    for (const account of accounts) {
      try {
        await refreshAccount(app, account.id);
      } catch (error) {
        errors.push(`${account.label}：${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await render(app);
    notify(app);
    if (errors.length && !options.quiet) {
      void vscode.window.showWarningMessage(errors.slice(0, 3).join("；"));
    }
  };
  if (options.quiet) {
    await run();
    return;
  }
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "正在刷新各账号用量" }, run);
}

async function refreshFromTree(app: AppRuntime, arg: unknown): Promise<void> {
  const id = await resolveAccountId(app, arg);
  if (!id) {
    return;
  }
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "正在刷新用量" }, async () => {
    await refreshAccount(app, id);
    await render(app);
    notify(app);
  });
}

async function refreshAccount(app: AppRuntime, id: string): Promise<void> {
  const meta = app.store.get(id);
  if (!meta) {
    throw new Error("找不到这个账号。");
  }
  const session = app.store.readSession(id);
  const storedAccess = session["cursorAuth/accessToken"];
  if (!storedAccess) {
    throw new Error(`${meta.label} 没有保存登录会话。`);
  }
  const accessToken = openAuthToken(storedAccess);
  const storedRefresh = session["cursorAuth/refreshToken"];
  const refreshToken = storedRefresh ? openAuthToken(storedRefresh) : undefined;
  const result = await fetchAccountUsage(accessToken, refreshToken, meta.usage?.cycleStart);
  const usage: UsageSnapshot = {
    ...result.usage,
    manualResetAt: meta.usage?.manualResetAt,
  };
  const nextSession: SessionEntries = { ...session };
  if (result.refreshed) {
    nextSession["cursorAuth/accessToken"] = sealAuthToken(result.accessToken);
    if (result.refreshToken) {
      nextSession["cursorAuth/refreshToken"] = sealAuthToken(result.refreshToken);
    }
  }
  const updated: AccountMeta = {
    ...meta,
    membershipType: usage.membershipType || meta.membershipType,
    subscriptionStatus: usage.subscriptionStatus || meta.subscriptionStatus,
    usage,
    updatedAt: new Date().toISOString(),
  };
  app.store.upsert(updated, nextSession);
  if (result.refreshed) {
    try {
      const live = await app.sessions.readLive();
      if (sessionEmail(live).toLowerCase() === meta.email.toLowerCase()) {
        await app.sessions.writeTokens({
          ...live,
          "cursorAuth/accessToken": nextSession["cursorAuth/accessToken"] || live["cursorAuth/accessToken"],
          "cursorAuth/refreshToken": nextSession["cursorAuth/refreshToken"] || live["cursorAuth/refreshToken"],
        });
      }
    } catch (error) {
      app.output.appendLine(error instanceof Error ? error.message : String(error));
    }
  }
}

async function addAccount(app: AppRuntime): Promise<void> {
  const live = await app.sessions.readLive();
  if (!sessionEmail(live) || !live["cursorAuth/accessToken"]) {
    void vscode.window.showErrorMessage("当前没有 Cursor 登录。请先登录，或用「新增账号」在新窗口登录。");
    return;
  }
  await saveCapturedSession(app, live, "添加当前账号");
}

async function addNewAccount(app: AppRuntime): Promise<void> {
  const profileDir = path.join(dataRoot(), "login-windows", String(Date.now()));
  fs.mkdirSync(profileDir, { recursive: true });
  try {
    launchLoginWindow(profileDir, cursorCliHint());
  } catch (error) {
    removeLoginProfile(profileDir);
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
    return;
  }

  const opened = await waitForLoginWindow(profileDir);
  if (!opened) {
    removeLoginProfile(profileDir);
    void vscode.window.showErrorMessage("没有打开独立的登录窗口。当前账号没有切换，请再点一次「新增账号」。");
    return;
  }

  const dbPath = loginStateDbPath(profileDir);
  let saved = false;
  while (!saved) {
    const choice = await vscode.window.showInformationMessage(
      "请在新打开的 Cursor 窗口里登录。这个窗口保持不动。登录好后点「已登录」。",
      { modal: true },
      "已登录"
    );
    if (choice !== "已登录") {
      break;
    }
    let captured: SessionEntries | undefined;
    try {
      if (!fs.existsSync(dbPath)) {
        throw new Error("新窗口还没有写出登录信息。");
      }
      captured = await app.sessions.readAt(dbPath);
    } catch (error) {
      app.output.appendLine(error instanceof Error ? error.message : String(error));
      void vscode.window.showWarningMessage("还没检测到登录。请在新窗口完成登录后再点「已登录」。");
      continue;
    }
    if (!sessionEmail(captured) || !captured["cursorAuth/accessToken"]) {
      void vscode.window.showWarningMessage("新窗口里还没有登录成功。请登录后再点「已登录」。");
      continue;
    }
    saved = await saveCapturedSession(app, captured, "新增账号");
  }

  await closeLoginWindow(profileDir);
  await delay(800);
  try {
    removeLoginProfile(profileDir);
  } catch (error) {
    app.output.appendLine(error instanceof Error ? error.message : String(error));
  }
}

function upsertCapturedSession(app: AppRuntime, live: SessionEntries, labelOverride?: string): AccountMeta {
  const email = sessionEmail(live);
  if (!email || !live["cursorAuth/accessToken"]) {
    throw new Error("没有可用的登录会话。");
  }
  const existing = app.store.getByEmail(email);
  const now = new Date().toISOString();
  const label =
    (labelOverride?.trim() ||
      existing?.label ||
      displayNameFromProfile(live["cursorAuth/cachedScopedProfile"]) ||
      email).slice(0, 40);
  const meta: AccountMeta = {
    id: existing?.id ?? accountIdForEmail(email),
    label,
    email,
    displayName: displayNameFromProfile(live["cursorAuth/cachedScopedProfile"]),
    membershipType: live["cursorAuth/stripeMembershipType"],
    subscriptionStatus: live["cursorAuth/stripeSubscriptionStatus"],
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    usage: existing?.usage,
    alertDay: existing?.alertDay,
  };
  app.store.upsert(meta, live);
  return meta;
}

async function saveCapturedSession(app: AppRuntime, live: SessionEntries, title: string): Promise<boolean> {
  const email = sessionEmail(live);
  if (!email || !live["cursorAuth/accessToken"]) {
    void vscode.window.showErrorMessage("没有可用的登录会话。");
    return false;
  }
  const existing = app.store.getByEmail(email);
  const suggested = existing?.label || displayNameFromProfile(live["cursorAuth/cachedScopedProfile"]) || email;
  const label = await vscode.window.showInputBox({
    title: existing ? "更新已保存的账号" : title,
    prompt: existing ? `${email} 已经保存过，将覆盖它的登录会话。` : `把 ${email} 保存到本机。当前窗口的登录不会被换掉。`,
    value: suggested,
    ignoreFocusOut: true,
  });
  if (!label?.trim()) {
    return false;
  }
  const meta = upsertCapturedSession(app, live, label);
  await refreshAccount(app, meta.id);
  await render(app);
  notify(app);
  void vscode.window.showInformationMessage(existing ? `已更新 ${meta.label}` : `已保存 ${meta.label}`);
  return true;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForLoginWindow(profileDir: string): Promise<boolean> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if (await loginWindowIsRunning(profileDir)) {
      return true;
    }
    await delay(500);
  }
  return false;
}

async function switchAccount(app: AppRuntime): Promise<void> {
  const live = await app.sessions.readLive();
  const current = sessionEmail(live).toLowerCase();
  const picks = app.store
    .list()
    .filter((account) => account.email.toLowerCase() !== current)
    .map((account) => ({ label: account.label, description: account.email, id: account.id }));
  if (!picks.length) {
    void vscode.window.showInformationMessage("没有可切换的其它账号。请先登录并添加。");
    return;
  }
  const picked = await vscode.window.showQuickPick(picks, { title: "切换账号", placeHolder: "切换后窗口会重载" });
  if (!picked) {
    return;
  }
  await confirmAndSwitch(app, picked.id);
}

async function switchTo(app: AppRuntime, arg: unknown): Promise<void> {
  const id = idFrom(arg);
  if (!id) {
    await switchAccount(app);
    return;
  }
  await confirmAndSwitch(app, id);
}

async function confirmAndSwitch(app: AppRuntime, id: string): Promise<void> {
  const meta = app.store.get(id);
  if (!meta) {
    return;
  }
  const live = await app.sessions.readLive();
  if (sessionEmail(live).toLowerCase() === meta.email.toLowerCase()) {
    void vscode.window.showInformationMessage(`${meta.label} 已经是当前账号。`);
    return;
  }
  const ok = await vscode.window.showWarningMessage(
    `切换到 ${meta.label}（${meta.email}）？Cursor 会退出并自动重新打开，设置里的账号才会一起换成新的。`,
    { modal: true },
    "切换"
  );
  if (ok !== "切换") {
    return;
  }
  try {
    await app.sessions.prepareSwitch(id);
    restartCursorToApplySession(app);
  } catch (error) {
    app.output.appendLine(error instanceof Error ? error.message : String(error));
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}

async function removeAccount(app: AppRuntime, arg: unknown): Promise<void> {
  const id = await resolveAccountId(app, arg);
  if (!id) {
    return;
  }
  const meta = app.store.get(id);
  if (!meta) {
    return;
  }
  const ok = await vscode.window.showWarningMessage(`删除本机保存的 ${meta.label}？不会注销 Cursor 官网账号。`, { modal: true }, "删除");
  if (ok !== "删除") {
    return;
  }
  app.store.remove(id);
  await render(app);
}

async function renameAccount(app: AppRuntime, arg: unknown): Promise<void> {
  const id = await resolveAccountId(app, arg);
  if (!id) {
    return;
  }
  const meta = app.store.get(id);
  if (!meta) {
    return;
  }
  const label = await vscode.window.showInputBox({ title: "重命名账号", value: meta.label, ignoreFocusOut: true });
  if (!label?.trim()) {
    return;
  }
  app.store.saveMeta({ ...meta, label: label.trim().slice(0, 40), updatedAt: new Date().toISOString() });
  await render(app);
}

async function updateSession(app: AppRuntime, arg: unknown): Promise<void> {
  const id = await resolveAccountId(app, arg);
  if (!id) {
    return;
  }
  const meta = app.store.get(id);
  if (!meta) {
    return;
  }
  const live = await app.sessions.readLive();
  const email = sessionEmail(live);
  if (email.toLowerCase() !== meta.email.toLowerCase() || !live["cursorAuth/accessToken"]) {
    void vscode.window.showErrorMessage(`请先登录 ${meta.email}，再更新这个账号的会话。`);
    return;
  }
  app.store.upsert(
    {
      ...meta,
      displayName: displayNameFromProfile(live["cursorAuth/cachedScopedProfile"]) || meta.displayName,
      membershipType: live["cursorAuth/stripeMembershipType"] || meta.membershipType,
      subscriptionStatus: live["cursorAuth/stripeSubscriptionStatus"] || meta.subscriptionStatus,
      updatedAt: new Date().toISOString(),
    },
    live
  );
  await refreshAccount(app, id);
  await render(app);
  void vscode.window.showInformationMessage(`已用当前登录更新 ${meta.label}`);
}

async function setResetDate(app: AppRuntime, arg: unknown): Promise<void> {
  const id = await resolveAccountId(app, arg);
  if (!id) {
    return;
  }
  const meta = app.store.get(id);
  if (!meta) {
    return;
  }
  const raw = await vscode.window.showInputBox({
    title: "手动设置重置日",
    prompt: "接口拉不到重置日时使用。格式 YYYY-MM-DD，按北京时间 0 点计算。留空可清除。",
    placeHolder: "2026-12-06",
    ignoreFocusOut: true,
  });
  if (raw == null) {
    return;
  }
  const usage: UsageSnapshot = { ...(meta.usage ?? {}) };
  if (!raw.trim()) {
    delete usage.manualResetAt;
  } else {
    const stamp = parseManualReset(raw);
    if (stamp == null) {
      void vscode.window.showErrorMessage("日期格式应为 YYYY-MM-DD。");
      return;
    }
    usage.manualResetAt = stamp;
  }
  app.store.saveMeta({ ...meta, usage, updatedAt: new Date().toISOString() });
  await render(app);
}

async function restoreBackup(app: AppRuntime): Promise<void> {
  const backups = app.store.listBackups();
  if (!backups.length) {
    void vscode.window.showInformationMessage("还没有切换备份。");
    return;
  }
  const picked = await vscode.window.showQuickPick(
    backups.map((item) => ({
      label: item.email || "未知邮箱",
      description: item.createdAt,
      detail: item.label,
      id: item.id,
    })),
    { title: "恢复切换前的会话", placeHolder: "恢复后 Cursor 会重新打开" }
  );
  if (!picked) {
    return;
  }
  const ok = await vscode.window.showWarningMessage(`恢复 ${picked.label} 的登录会话？Cursor 会退出并自动重新打开。`, { modal: true }, "恢复");
  if (ok !== "恢复") {
    return;
  }
  try {
    await app.sessions.prepareRestore(picked.id);
    restartCursorToApplySession(app);
  } catch (error) {
    void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
  }
}

export function restartCursorToApplySession(app: AppRuntime): void {
  const openArgs: string[] = [];
  if (vscode.workspace.workspaceFile?.scheme === "file") {
    openArgs.push(vscode.workspace.workspaceFile.fsPath);
  } else {
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      openArgs.push(folder.uri.fsPath);
    }
  }
  startRelaunchJob(
    {
      dbPath: cursorStateDbPath(),
      workerPath: app.workerPath,
      nodePath: app.nodePath,
      sessionPath: pendingSessionPath(),
      cursorCli: findCursorCli(cursorCliHint()),
      openArgs,
    },
    app.relaunchPath
  );
  void vscode.commands.executeCommand("workbench.action.quit");
}

async function showDetails(app: AppRuntime, arg: unknown): Promise<void> {
  const id = idFrom(arg) ?? (await resolveAccountId(app, undefined));
  if (!id) {
    return;
  }
  const meta = app.store.get(id);
  if (!meta) {
    return;
  }
  const text = detailText(meta);
  app.output.clear();
  app.output.appendLine(text);
  app.output.show(true);
}

function notify(app: AppRuntime): void {
  const config = vscode.workspace.getConfiguration("cursorAccountManager");
  const low = config.get<number>("lowUsagePercent") ?? 80;
  const hours = config.get<number>("resetWarningHours") ?? 24;
  const day = shanghaiDay();
  for (const account of app.store.list()) {
    const kinds = pendingAlerts(account, low, hours);
    if (!kinds.length) {
      continue;
    }
    const messages: string[] = [];
    if (kinds.includes("usage")) {
      messages.push(`${account.label} 用量已到 ${Math.round(account.usage?.percentUsed ?? 0)}%`);
    }
    if (kinds.includes("reset")) {
      messages.push(`${account.label} 将在 ${hours} 小时内重置额度`);
    }
    void vscode.window.showWarningMessage(messages.join("；"));
    app.store.saveMeta({
      ...account,
      alertDay: {
        usage: kinds.includes("usage") ? day : account.alertDay?.usage,
        reset: kinds.includes("reset") ? day : account.alertDay?.reset,
      },
    });
  }
}

async function resolveAccountId(app: AppRuntime, arg: unknown): Promise<string | undefined> {
  const direct = idFrom(arg);
  if (direct) {
    return direct;
  }
  const picks = app.store.list().map((account) => ({ label: account.label, description: account.email, id: account.id }));
  if (!picks.length) {
    void vscode.window.showInformationMessage("还没有保存的账号。");
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(picks, { title: "选择账号" });
  return picked?.id;
}

function idFrom(arg: unknown): string | undefined {
  if (typeof arg === "string" && arg) {
    return arg;
  }
  return undefined;
}
