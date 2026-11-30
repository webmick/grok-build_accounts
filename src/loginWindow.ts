import { execFile, spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";

export function findCursorCli(): string {
  const localAppData = process.env.LOCALAPPDATA || "";
  const candidates = [
    path.join(localAppData, "Programs", "cursor", "resources", "app", "bin", "cursor.cmd"),
    path.join(localAppData, "Programs", "Cursor", "resources", "app", "bin", "cursor.cmd"),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("找不到 Cursor 启动程序，无法打开新增账号窗口。");
  }
  return found;
}

export function launchLoginWindow(profileDir: string): void {
  fs.mkdirSync(profileDir, { recursive: true });
  const child = spawn(findCursorCli(), ["--user-data-dir", profileDir, "--new-window"], {
    detached: true,
    stdio: "ignore",
    shell: true,
    windowsHide: false,
  });
  child.unref();
}

export function loginWindowIsRunning(profileDir: string): Promise<boolean> {
  const script = "$needle = $env:CAM_PROFILE.ToLowerInvariant(); $hit = Get-CimInstance Win32_Process -Filter \"Name = 'Cursor.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains($needle) } | Select-Object -First 1; if ($hit) { exit 0 } else { exit 1 }";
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
