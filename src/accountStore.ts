import { createHash } from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { AccountMeta, BackupInfo, PendingSwitch, SessionEntries } from "./types";

export function dataRoot(): string {
  const root = path.join(os.homedir(), ".grok_build_accounts");
  const legacy = path.join(os.homedir(), ".cursor-account-manager");
  if (!fs.existsSync(root) && fs.existsSync(legacy)) {
    try {
      fs.renameSync(legacy, root);
    } catch {
      return legacy;
    }
  }
  return root;
}

export function pendingSessionPath(root = dataRoot()): string {
  return path.join(root, "pending-session.json");
}

export function openPanelIntentPath(root = dataRoot()): string {
  return path.join(root, "open-panel-intent.json");
}

export function cursorStateDbPath(): string {
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return path.join(appData, "Cursor", "User", "globalStorage", "state.vscdb");
}

export function accountIdForEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 16);
}

function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.copyFileSync(tmp, file);
  fs.rmSync(tmp, { force: true });
}

function readJson<T>(file: string): T | undefined {
  if (!fs.existsSync(file)) {
    return undefined;
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

export class AccountStore {
  constructor(private readonly root: string) {
    fs.mkdirSync(path.join(root, "accounts"), { recursive: true });
    fs.mkdirSync(path.join(root, "backups"), { recursive: true });
  }

  list(): AccountMeta[] {
    const dir = path.join(this.root, "accounts");
    if (!fs.existsSync(dir)) {
      return [];
    }
    const metas: AccountMeta[] = [];
    for (const name of fs.readdirSync(dir)) {
      const meta = readJson<AccountMeta>(path.join(dir, name, "meta.json"));
      if (meta?.id && meta.email) {
        metas.push(meta);
      }
    }
    return metas.sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
  }

  get(id: string): AccountMeta | undefined {
    return readJson<AccountMeta>(this.metaPath(id));
  }

  getByEmail(email: string): AccountMeta | undefined {
    const wanted = email.trim().toLowerCase();
    return this.list().find((item) => item.email.toLowerCase() === wanted);
  }

  readSession(id: string): SessionEntries {
    return readJson<SessionEntries>(this.sessionPath(id)) ?? {};
  }

  upsert(meta: AccountMeta, session: SessionEntries): void {
    writeJson(this.metaPath(meta.id), meta);
    writeJson(this.sessionPath(meta.id), session);
  }

  saveMeta(meta: AccountMeta): void {
    writeJson(this.metaPath(meta.id), meta);
  }

  remove(id: string): void {
    fs.rmSync(path.join(this.root, "accounts", id), { recursive: true, force: true });
  }

  readPending(): PendingSwitch | undefined {
    return readJson<PendingSwitch>(this.pendingPath());
  }

  readPendingSession(): SessionEntries | undefined {
    return readJson<SessionEntries>(this.pendingSessionPath());
  }

  writePending(pending: PendingSwitch, session: SessionEntries): void {
    writeJson(this.pendingPath(), pending);
    writeJson(this.pendingSessionPath(), session);
  }

  clearPending(): void {
    fs.rmSync(this.pendingPath(), { force: true });
    fs.rmSync(this.pendingSessionPath(), { force: true });
  }

  markOpenPanel(accountId: string): void {
    writeJson(openPanelIntentPath(this.root), { accountId, createdAt: new Date().toISOString() });
  }

  consumeOpenPanel(): string | undefined {
    const file = openPanelIntentPath(this.root);
    const intent = readJson<{ accountId?: string }>(file);
    fs.rmSync(file, { force: true });
    return intent?.accountId;
  }

  writeBackup(session: SessionEntries, info: { email?: string; label?: string }): string {
    const createdAt = new Date().toISOString();
    const id = createdAt.replace(/[:.]/g, "-");
    const dir = path.join(this.root, "backups", id);
    writeJson(path.join(dir, "session.json"), session);
    writeJson(path.join(dir, "info.json"), { id, createdAt, email: info.email, label: info.label });
    this.pruneBackups(12);
    return id;
  }

  listBackups(): BackupInfo[] {
    const dir = path.join(this.root, "backups");
    if (!fs.existsSync(dir)) {
      return [];
    }
    const items: BackupInfo[] = [];
    for (const name of fs.readdirSync(dir)) {
      const info = readJson<BackupInfo>(path.join(dir, name, "info.json"));
      if (info?.id) {
        items.push(info);
      }
    }
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  readBackup(id: string): SessionEntries | undefined {
    return readJson<SessionEntries>(path.join(this.root, "backups", id, "session.json"));
  }

  private pruneBackups(keep: number): void {
    const extras = this.listBackups().slice(keep);
    for (const item of extras) {
      fs.rmSync(path.join(this.root, "backups", item.id), { recursive: true, force: true });
    }
  }

  private pendingPath(): string {
    return path.join(this.root, "pending-switch.json");
  }

  private pendingSessionPath(): string {
    return pendingSessionPath(this.root);
  }

  private metaPath(id: string): string {
    return path.join(this.root, "accounts", id, "meta.json");
  }

  private sessionPath(id: string): string {
    return path.join(this.root, "accounts", id, "session.json");
  }
}
