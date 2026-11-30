import { spawnSync } from "child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import * as fs from "fs";
import * as path from "path";

const STORAGE_PREFIX = "cursor-safe-storage:v1:";
const KEY_PREFIX = "DPAPI";

let cachedKey: Buffer | undefined;

/** Cursor 把 access/refresh 以本机密钥加密后写入状态库。调用接口前要先解开。 */
export function openAuthToken(stored: string): string {
  if (!stored.startsWith(STORAGE_PREFIX)) {
    return stored;
  }
  const packed = Buffer.from(stored.slice(STORAGE_PREFIX.length), "base64");
  if (packed.subarray(0, 3).toString("latin1") !== "v10" || packed.length < 3 + 12 + 16) {
    throw new Error("无法解密登录令牌：密文格式不是当前 Cursor 的本机加密。");
  }
  const key = loadKey();
  const iv = packed.subarray(3, 15);
  const tag = packed.subarray(packed.length - 16);
  const body = packed.subarray(15, packed.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}

/** 刷新得到的新令牌写回状态库前，按 Cursor 的格式重新加密。 */
export function sealAuthToken(plain: string): string {
  if (plain.startsWith(STORAGE_PREFIX)) {
    return plain;
  }
  let key: Buffer;
  try {
    key = loadKey();
  } catch {
    return plain;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const packed = Buffer.concat([Buffer.from("v10"), iv, body, cipher.getAuthTag()]);
  return STORAGE_PREFIX + packed.toString("base64");
}

function loadKey(): Buffer {
  if (cachedKey) {
    return cachedKey;
  }
  const appData = process.env.APPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Roaming");
  const file = path.join(appData, "Cursor", "Local State");
  if (!fs.existsSync(file)) {
    throw new Error("找不到 Cursor 的本机密钥，无法读取加密后的登录令牌。");
  }
  const state = JSON.parse(fs.readFileSync(file, "utf8")) as { os_crypt?: { encrypted_key?: string } };
  const encoded = state.os_crypt?.encrypted_key;
  if (!encoded) {
    throw new Error("Cursor 本机密钥不完整，无法读取加密后的登录令牌。");
  }
  const wrapped = Buffer.from(encoded, "base64");
  if (wrapped.subarray(0, KEY_PREFIX.length).toString("utf8") !== KEY_PREFIX) {
    throw new Error("Cursor 本机密钥格式无法识别。");
  }
  cachedKey = unprotect(wrapped.subarray(KEY_PREFIX.length));
  if (cachedKey.length !== 32) {
    cachedKey = undefined;
    throw new Error("Cursor 本机密钥长度异常。");
  }
  return cachedKey;
}

function unprotect(blob: Buffer): Buffer {
  const script = [
    "Add-Type -AssemblyName System.Security",
    "$blob = [Convert]::FromBase64String($env:CAM_BLOB)",
    "$plain = [System.Security.Cryptography.ProtectedData]::Unprotect($blob, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Out.Write([Convert]::ToBase64String($plain))",
  ].join("; ");
  const result = spawnSync("powershell.exe", ["-NoProfile", "-Command", script], {
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, CAM_BLOB: blob.toString("base64") },
  });
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new Error("无法用当前 Windows 用户解开 Cursor 的登录令牌。");
  }
  return Buffer.from(result.stdout.trim(), "base64");
}
