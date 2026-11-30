/**
 * 独立进程运行，使用系统 Node 22 的 node:sqlite。
 * Cursor 的 state.vscdb 可能有十几 GB，不能整库读进内存。
 * 只通过 stdin/stdout 交换 JSON，不打印键值。
 */
import { DatabaseSync } from "node:sqlite";

interface RequestPayload {
  cmd: "read" | "write";
  dbPath: string;
  keys: string[];
  entries?: Record<string, string>;
}

function decode(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (value == null) {
    return "";
  }
  return Buffer.from(value as Uint8Array).toString("utf8");
}

function fail(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  const busy = /SQLITE_BUSY|database is locked/i.test(message);
  process.stdout.write(
    JSON.stringify({
      ok: false,
      error: busy ? "Cursor 正在占用状态库。请只留一个窗口后重试。" : "读写 Cursor 状态库失败。",
    })
  );
  process.exit(1);
}

function main(): void {
  const chunks: Buffer[] = [];
  process.stdin.on("data", (chunk: Buffer) => chunks.push(chunk));
  process.stdin.on("end", () => {
    try {
      const payload = JSON.parse(Buffer.concat(chunks).toString("utf8")) as RequestPayload;
      if (!payload.dbPath || !Array.isArray(payload.keys)) {
        throw new Error("bad request");
      }
      if (payload.cmd === "read") {
        const db = new DatabaseSync(payload.dbPath, { readOnly: true, timeout: 8000 });
        try {
          const stmt = db.prepare("SELECT value FROM ItemTable WHERE key = ?");
          const entries: Record<string, string> = {};
          for (const key of payload.keys) {
            const row = stmt.get(key) as { value?: unknown } | undefined;
            if (row && row.value != null) {
              entries[key] = decode(row.value);
            }
          }
          process.stdout.write(JSON.stringify({ ok: true, entries }));
        } finally {
          db.close();
        }
        return;
      }
      if (payload.cmd === "write") {
        const db = new DatabaseSync(payload.dbPath, { timeout: 8000 });
        try {
          db.exec("BEGIN IMMEDIATE");
          const upsert = db.prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
          const remove = db.prepare("DELETE FROM ItemTable WHERE key = ?");
          const entries = payload.entries ?? {};
          for (const key of payload.keys) {
            const value = entries[key];
            if (typeof value === "string") {
              upsert.run(key, value);
            } else {
              remove.run(key);
            }
          }
          db.exec("COMMIT");
          try {
            db.exec("PRAGMA wal_checkpoint(PASSIVE)");
          } catch {
            // 检查点失败不影响已提交的键。
          }
          const check = db.prepare("SELECT value FROM ItemTable WHERE key = ?");
          const row = check.get("cursorAuth/cachedEmail") as { value?: unknown } | undefined;
          process.stdout.write(JSON.stringify({ ok: true, email: row ? decode(row.value) : "" }));
        } catch (error) {
          try {
            db.exec("ROLLBACK");
          } catch {
            // 事务可能还没开始。
          }
          throw error;
        } finally {
          db.close();
        }
        return;
      }
      throw new Error("unknown command");
    } catch (error) {
      fail(error);
    }
  });
}

main();
