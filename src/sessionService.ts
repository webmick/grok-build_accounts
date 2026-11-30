import * as path from "path";
import { AccountStore } from "./accountStore";
import { readLiveSession, runSqliteWorker, sessionEmail, writeLiveSession } from "./sqliteClient";
import type { PendingSwitch, SessionEntries } from "./types";

export class SessionService {
  constructor(
    private readonly store: AccountStore,
    private readonly nodePath: string,
    private readonly workerPath: string,
    private readonly dbPath: string
  ) {}

  readLive(): Promise<SessionEntries> {
    return readLiveSession(this.nodePath, this.workerPath, this.dbPath);
  }

  readAt(dbPath: string): Promise<SessionEntries> {
    return readLiveSession(this.nodePath, this.workerPath, dbPath);
  }

  async applySession(entries: SessionEntries, pending: PendingSwitch): Promise<void> {
    await writeLiveSession(this.nodePath, this.workerPath, this.dbPath, entries);
    const live = await this.readLive();
    const email = sessionEmail(live).toLowerCase();
    if (email && email !== pending.email.toLowerCase()) {
      throw new Error("写入后的登录邮箱和目标账号不一致，已停止切换。");
    }
    this.store.writePending(pending, entries);
  }

  writeTokens(entries: SessionEntries): Promise<void> {
    return writeLiveSession(this.nodePath, this.workerPath, this.dbPath, entries);
  }

  /**
   * Cursor 退出时可能把内存里的旧登录写回状态库。
   * 若重载后邮箱不对，再写一次目标会话。
   */
  async reapplyPending(): Promise<"ok" | "reload" | "giveup" | "idle"> {
    const pending = this.store.readPending();
    if (!pending) {
      return "idle";
    }
    const live = await this.readLive();
    const email = sessionEmail(live).toLowerCase();
    if (email && email === pending.email.toLowerCase()) {
      this.store.clearPending();
      return "ok";
    }
    if (pending.attempts >= 2) {
      this.store.clearPending();
      return "giveup";
    }
    const session = this.store.readPendingSession() ?? this.store.readSession(pending.accountId);
    if (!sessionEmail(session)) {
      this.store.clearPending();
      return "giveup";
    }
    this.store.writePending({ ...pending, attempts: pending.attempts + 1 }, session);
    return "reload";
  }

  async prepareSwitch(accountId: string): Promise<void> {
    const meta = this.store.get(accountId);
    const session = this.store.readSession(accountId);
    const targetEmail = sessionEmail(session);
    if (!meta || !targetEmail) {
      throw new Error("这个账号没有可用的登录会话。");
    }
    const current = await this.readLive();
    const currentEmail = sessionEmail(current);
    this.store.writeBackup(current, { email: currentEmail, label: "切换前" });
    const existing = currentEmail ? this.store.getByEmail(currentEmail) : undefined;
    if (existing) {
      const previous = this.store.get(existing.id);
      if (previous) {
        this.store.upsert(previous, current);
      }
    }
    this.store.writePending({ accountId, email: targetEmail, attempts: 1 }, session);
  }

  async switchTo(accountId: string): Promise<void> {
    await this.prepareSwitch(accountId);
    const pending = this.store.readPending();
    const session = this.store.readPendingSession();
    if (!pending || !session) {
      throw new Error("这个账号没有可用的登录会话。");
    }
    await this.applySession(session, pending);
  }

  async prepareRestore(backupId: string): Promise<string> {
    const session = this.store.readBackup(backupId);
    const email = session ? sessionEmail(session) : "";
    if (!session || !email) {
      throw new Error("这份备份里没有登录会话。");
    }
    const current = await this.readLive();
    this.store.writeBackup(current, { email: sessionEmail(current), label: "恢复前" });
    const match = this.store.getByEmail(email);
    this.store.writePending({ accountId: match?.id ?? "backup", email, attempts: 1 }, session);
    return email;
  }

  async restoreBackup(backupId: string): Promise<string> {
    const email = await this.prepareRestore(backupId);
    const pending = this.store.readPending();
    const session = this.store.readPendingSession();
    if (!pending || !session) {
      throw new Error("这份备份里没有登录会话。");
    }
    await this.applySession(session, pending);
    return email;
  }
}

export function workerPathFrom(extensionPath: string): string {
  return path.join(extensionPath, "out", "sqliteWorker.js");
}

export { runSqliteWorker };
