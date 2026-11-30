import { execFile, spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { dataRoot } from "./accountStore";
import { writeLiveSession } from "./sqliteClient";

export interface RelaunchJob {
  dbPath: string;
  workerPath: string;
  nodePath: string;
  sessionPath: string;
  cursorCli: string;
  openArgs: string[];
}

export function relaunchJobPath(): string {
  return path.join(dataRoot(), "relaunch-job.json");
}

export function startRelaunchJob(job: RelaunchJob, relaunchScript: string): void {
  fs.mkdirSync(path.dirname(relaunchJobPath()), { recursive: true });
  fs.writeFileSync(relaunchJobPath(), JSON.stringify(job, null, 2), "utf8");
  const child = spawn(job.nodePath, [relaunchScript, relaunchJobPath()], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: { ...process.env, NODE_NO_WARNINGS: "1" },
  });
  child.unref();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cursorMainStillRunning(): Promise<boolean> {
  const script = [
    "$hits = Get-CimInstance Win32_Process -Filter \"Name = 'Cursor.exe'\" | Where-Object {",
    "  $_.CommandLine -and ($_.CommandLine -notmatch '--type=') -and ($_.CommandLine -notmatch 'login-windows')",
    "}",
    "if ($hits) { exit 0 } else { exit 1 }",
  ].join("; ");
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-Command", script], { windowsHide: true }, (error) => {
      resolve(!error);
    });
  });
}

async function waitForCursorExit(timeoutMs = 60_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!(await cursorMainStillRunning())) {
      await sleep(800);
      if (!(await cursorMainStillRunning())) {
        return;
      }
    }
    await sleep(400);
  }
}

async function runJob(jobPath: string): Promise<void> {
  const job = JSON.parse(fs.readFileSync(jobPath, "utf8")) as RelaunchJob;
  await waitForCursorExit();
  const session = JSON.parse(fs.readFileSync(job.sessionPath, "utf8")) as Record<string, string>;
  await writeLiveSession(job.nodePath, job.workerPath, job.dbPath, session);
  const child = spawn(job.cursorCli, job.openArgs, {
    detached: true,
    stdio: "ignore",
    shell: true,
    windowsHide: false,
  });
  child.unref();
  try {
    fs.rmSync(jobPath, { force: true });
  } catch {
    // 启动 Cursor 比删文件更重要。
  }
}

if (require.main === module) {
  const jobPath = process.argv[2] || relaunchJobPath();
  runJob(jobPath).catch((error) => {
    fs.appendFileSync(path.join(dataRoot(), "relaunch.log"), `${new Date().toISOString()} ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
