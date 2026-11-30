import { spawn } from "child_process";
import * as fs from "fs";
import { AUTH_KEYS, type SessionEntries } from "./authKeys";

export interface WorkerResult {
  ok: boolean;
  entries?: SessionEntries;
  email?: string;
  error?: string;
}

export function runSqliteWorker(nodePath: string, workerPath: string, payload: unknown, timeoutMs = 30_000): Promise<WorkerResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(nodePath, [workerPath], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, NODE_NO_WARNINGS: "1" },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("读写 Cursor 状态库超时。"));
    }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const line = stdout
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .pop();
      if (!line) {
        reject(new Error(`状态库助手没有返回结果（code ${code}）。${stderr.slice(0, 240)}`));
        return;
      }
      try {
        const parsed = JSON.parse(line) as WorkerResult;
        if (!parsed.ok) {
          reject(new Error(parsed.error || "读写 Cursor 状态库失败。"));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new Error(`状态库助手返回了无法解析的内容（code ${code}）。`));
      }
    });
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

export async function readLiveSession(nodePath: string, workerPath: string, dbPath: string): Promise<SessionEntries> {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`找不到 Cursor 状态库：${dbPath}`);
  }
  const result = await runSqliteWorker(nodePath, workerPath, {
    cmd: "read",
    dbPath,
    keys: AUTH_KEYS,
  });
  return result.entries ?? {};
}

export async function writeLiveSession(
  nodePath: string,
  workerPath: string,
  dbPath: string,
  entries: SessionEntries
): Promise<void> {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`找不到 Cursor 状态库：${dbPath}`);
  }
  const clean: SessionEntries = {};
  for (const key of AUTH_KEYS) {
    const value = entries[key];
    if (typeof value === "string") {
      clean[key] = value;
    }
  }
  await runSqliteWorker(nodePath, workerPath, {
    cmd: "write",
    dbPath,
    entries: clean,
    keys: AUTH_KEYS,
  });
}

export function sessionEmail(entries: SessionEntries): string {
  return (entries["cursorAuth/cachedEmail"] || "").trim();
}
