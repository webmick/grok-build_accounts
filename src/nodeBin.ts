import { execFile } from "child_process";
import * as fs from "fs";
import * as path from "path";

export function findNodeBinary(explicitPath?: string): Promise<string> {
  if (explicitPath && explicitPath.trim()) {
    return assertNode22(explicitPath.trim());
  }
  return new Promise((resolve, reject) => {
    execFile("where.exe", ["node"], { windowsHide: true }, (error, stdout) => {
      const fromPath = error
        ? []
        : stdout
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
      const candidates = [...fromPath, ...fallbackNodePaths()];
      if (!candidates.length) {
        reject(new Error("找不到 Node.js。请安装 Node.js 22 或在设置里填写 cursorAccountManager.nodePath。"));
        return;
      }
      void pickNode(candidates).then(resolve, reject);
    });
  });
}

async function pickNode(candidates: string[]): Promise<string> {
  let lastError = "没有可用的 Node.js 22+";
  for (const candidate of candidates) {
    try {
      return await assertNode22(candidate);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }
  throw new Error(lastError);
}

function fallbackNodePaths(): string[] {
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const localAppData = process.env.LOCALAPPDATA || "";
  const nvmSymlink = process.env.NVM_SYMLINK || "";
  return [
    nvmSymlink ? path.join(nvmSymlink, "node.exe") : "",
    "C:\\nvm4w\\nodejs\\node.exe",
    path.join(programFiles, "nodejs", "node.exe"),
    localAppData ? path.join(localAppData, "Programs", "nodejs", "node.exe") : "",
  ].filter(Boolean);
}

function assertNode22(nodePath: string): Promise<string> {
  if (!fs.existsSync(nodePath)) {
    return Promise.reject(new Error(`Node.js 路径不存在：${nodePath}`));
  }
  return new Promise((resolve, reject) => {
    execFile(nodePath, ["-p", "process.versions.node"], { windowsHide: true }, (error, stdout) => {
      if (error) {
        reject(new Error(`无法运行 Node.js：${nodePath}`));
        return;
      }
      const major = Number(stdout.trim().split(".")[0]);
      if (!Number.isFinite(major) || major < 22) {
        reject(new Error(`需要 Node.js 22 或更高版本来读写 Cursor 状态库，当前是 ${stdout.trim()}（${nodePath}）。`));
        return;
      }
      resolve(nodePath);
    });
  });
}
