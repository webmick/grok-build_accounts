import { execFile, execFileSync, spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";

export interface CursorCliHint {
  /** 当前 Cursor 的 resources/app，一般用 vscode.env.appRoot */
  appRoot?: string;
  /** 可选覆盖；正常情况不需要填 */
  configuredPath?: string;
  /** 扩展宿主进程路径，默认 process.execPath */
  execPath?: string;
}

/**
 * 解析用来再开一个 Cursor 窗口的启动程序。
 * 不依赖固定安装目录：优先用当前正在运行的这份 Cursor。
 */
export function findCursorCli(hint: CursorCliHint = {}): string {
  const configured = hint.configuredPath?.trim();
  if (configured) {
    if (!fs.existsSync(configured)) {
      throw new Error(`设置里的 Cursor 路径不存在：${configured}`);
    }
    return configured;
  }

  const candidates = collectCursorCandidates(hint);
  const found = pickExisting(candidates);
  if (!found) {
    throw new Error(
      "找不到当前 Cursor 启动程序。扩展会按「当前运行中的 Cursor」定位，不依赖固定安装路径。若仍失败，可在设置里填写 cursorAccountManager.cursorPath。"
    );
  }
  return found;
}

function collectCursorCandidates(hint: CursorCliHint): string[] {
  const list: string[] = [];
  const push = (value?: string) => {
    if (!value) {
      return;
    }
    const normalized = path.normalize(value);
    if (!list.includes(normalized)) {
      list.push(normalized);
    }
  };
  const pushInstallRoot = (installRoot?: string) => {
    if (!installRoot) {
      return;
    }
    push(path.join(installRoot, "resources", "app", "bin", "cursor.cmd"));
    push(path.join(installRoot, "resources", "app", "bin", "cursor"));
    push(path.join(installRoot, "Cursor.exe"));
    push(path.join(installRoot, "cursor.exe"));
  };
  const pushAppRoot = (appRoot?: string) => {
    if (!appRoot) {
      return;
    }
    push(path.join(appRoot, "bin", "cursor.cmd"));
    push(path.join(appRoot, "bin", "cursor"));
    push(path.join(appRoot, "..", "..", "Cursor.exe"));
    push(path.join(appRoot, "..", "..", "cursor.exe"));
  };

  // 1) 当前扩展所在的 Cursor（开箱即用，路径随本机安装走）
  pushAppRoot(hint.appRoot);

  // 2) 扩展宿主可执行文件（通常就是 Cursor.exe）
  const execPath = hint.execPath || process.execPath;
  pushFromExecutable(execPath, push, pushInstallRoot, pushAppRoot);

  // 3) 本机正在跑的 Cursor 主进程（与安装目录无关）
  for (const exePath of runningCursorExecutables()) {
    pushFromExecutable(exePath, push, pushInstallRoot, pushAppRoot);
  }

  // 4) PATH 里的 cursor 启动脚本（若用户配过）
  for (const fromPath of whereCursor()) {
    push(fromPath);
    pushFromExecutable(fromPath, push, pushInstallRoot, pushAppRoot);
  }

  return list;
}

function pushFromExecutable(
  filePath: string,
  push: (value?: string) => void,
  pushInstallRoot: (root?: string) => void,
  pushAppRoot: (root?: string) => void
): void {
  if (!filePath) {
    return;
  }
  push(filePath);
  const lower = filePath.toLowerCase();
  const dir = path.dirname(filePath);

  if (lower.endsWith("cursor.exe")) {
    pushInstallRoot(dir);
    return;
  }

  // .../resources/app/bin/cursor.cmd 或 cursor
  if (lower.endsWith("cursor.cmd") || /(^|[\\/])cursor$/.test(lower)) {
    push(path.join(dir, "cursor.cmd"));
    push(path.join(dir, "cursor"));
    pushAppRoot(path.join(dir, ".."));
    pushInstallRoot(path.join(dir, "..", "..", ".."));
  }
}

function pickExisting(candidates: string[]): string | undefined {
  const rank = (filePath: string): number => {
    const lower = filePath.toLowerCase();
    if (lower.endsWith("cursor.cmd")) {
      return 0;
    }
    if (lower.endsWith("cursor.exe")) {
      return 1;
    }
    if (lower.endsWith(`${path.sep}cursor`) || lower.endsWith("/cursor")) {
      return 2;
    }
    return 3;
  };
  return [...candidates]
    .filter((candidate) => fs.existsSync(candidate))
    .sort((a, b) => rank(a) - rank(b))[0];
}

function whereCursor(): string[] {
  try {
    const stdout = execFileSync("where.exe", ["cursor"], { encoding: "utf8", windowsHide: true });
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function runningCursorExecutables(): string[] {
  try {
    const script =
      "Get-CimInstance Win32_Process -Filter \"Name = 'Cursor.exe'\" | Where-Object { $_.ExecutablePath } | Select-Object -ExpandProperty ExecutablePath -Unique";
    const stdout = execFileSync("powershell.exe", ["-NoProfile", "-Command", script], {
      encoding: "utf8",
      windowsHide: true,
    });
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function launchLoginWindow(profileDir: string, hint: CursorCliHint = {}): void {
  fs.mkdirSync(profileDir, { recursive: true });
  const child = spawn(findCursorCli(hint), ["--user-data-dir", profileDir, "--new-window"], {
    detached: true,
    stdio: "ignore",
    shell: true,
    windowsHide: false,
  });
  child.unref();
}

export function loginWindowIsRunning(profileDir: string): Promise<boolean> {
  const script =
    "$needle = $env:CAM_PROFILE.ToLowerInvariant(); $hit = Get-CimInstance Win32_Process -Filter \"Name = 'Cursor.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains($needle) } | Select-Object -First 1; if ($hit) { exit 0 } else { exit 1 }";
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-Command", script],
      { windowsHide: true, env: { ...process.env, CAM_PROFILE: profileDir } },
      (error) => resolve(!error)
    );
  });
}

export function loginStateDbPath(profileDir: string): string {
  return path.join(profileDir, "User", "globalStorage", "state.vscdb");
}

export function closeLoginWindow(profileDir: string): Promise<void> {
  const script = [
    "$needle = $env:CAM_PROFILE.ToLowerInvariant()",
    "Get-CimInstance Win32_Process -Filter \"Name = 'Cursor.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains($needle) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
  ].join("; ");
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-Command", script],
      {
        windowsHide: true,
        env: { ...process.env, CAM_PROFILE: profileDir },
      },
      () => resolve()
    );
  });
}

export function removeLoginProfile(profileDir: string): void {
  fs.rmSync(profileDir, { recursive: true, force: true });
}
