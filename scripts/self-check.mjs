import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { AccountStore, accountIdForEmail } = require("../out/accountStore.js");
const { pendingAlerts } = require("../out/alerts.js");
const { formatReset, parseManualReset, usageBrief } = require("../out/format.js");
const { parseUsage } = require("../out/usageClient.js");
const { SessionService } = require("../out/sessionService.js");
const { readLiveSession, writeLiveSession } = require("../out/sqliteClient.js");
const { findCursorCli } = require("../out/loginWindow.js");
const { openAuthToken, sealAuthToken } = require("../out/tokenVault.js");

const root = path.dirname(fileURLToPath(import.meta.url));
const worker = path.join(root, "..", "out", "sqliteWorker.js");
const nodePath = process.execPath;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const period = {
  billingCycleStart: "1795941309677",
  billingCycleEnd: "1796546109677",
  planUsage: { totalPercentUsed: 3.3, autoPercentUsed: 3.3 },
  displayMessage: "You've used 3% of your included usage",
};
const plan = {
  planInfo: {
    planName: "Premium",
    includedUsagePeriod: "INCLUDED_USAGE_PERIOD_WEEKLY",
    includedUsageResetsAt: "1796546109677",
  },
};
const aggregated = {
  aggregations: [
    { inputTokens: "1000", outputTokens: "200", cacheReadTokens: "3000", cacheWriteTokens: "40" },
    { inputTokens: "5", outputTokens: "1", cacheReadTokens: "0", cacheWriteTokens: "0" },
  ],
};
const usage = parseUsage(period, plan, aggregated, { membershipType: "pro", subscriptionStatus: "active" });
assert(usage.planName === "Premium", "plan name");
assert(usage.percentUsed === 3.3, "percent");
assert(usage.usagePeriod === "weekly", "weekly");
assert(usage.resetAt === 1796546109677, "reset");
assert(usage.inputTokens === 1005, "input tokens");
assert(usage.outputTokens === 201, "output tokens");
assert(usage.cacheReadTokens === 3000, "cache read");
assert(parseManualReset("2026-12-06") === Date.parse("2026-12-06T00:00:00+08:00"), "manual reset");
assert(formatReset(Date.now() + 3 * 3600_000).includes("小时后重置"), "reset hours");
assert(usageBrief({ percentUsed: 10, resetAt: Date.now() + 5 * 86400_000, inputTokens: 1500 }).includes("token"), "brief");

const alerts = pendingAlerts(
  { id: "a", label: "A", email: "a@example.com", createdAt: "", updatedAt: "", usage: { percentUsed: 90, resetAt: Date.now() + 3600_000 } },
  80,
  24
);
assert(alerts.includes("usage") && alerts.includes("reset"), "alerts");

const dir = mkdtempSync(path.join(tmpdir(), "cam-"));
try {
  const store = new AccountStore(dir);
  const session = {
    "cursorAuth/cachedEmail": "a@example.com",
    "cursorAuth/accessToken": "token-a",
    "cursorAuth/stripeMembershipType": "premium",
  };
  store.upsert(
    {
      id: accountIdForEmail("a@example.com"),
      label: "甲",
      email: "a@example.com",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    session
  );
  assert(store.getByEmail("A@example.com")?.label === "甲", "lookup");
  assert(store.readSession(accountIdForEmail("a@example.com"))["cursorAuth/accessToken"] === "token-a", "session roundtrip");
  store.writePending({ accountId: "x", email: "b@example.com", attempts: 1 }, { "cursorAuth/cachedEmail": "b@example.com" });
  assert(store.readPending()?.email === "b@example.com", "pending");
  store.clearPending();
  assert(store.readPending() == null && store.readPendingSession() == null, "pending cleared");

  const dbPath = path.join(dir, "state.vscdb");
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)");
  db.prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?)").run("cursorAuth/cachedEmail", "old@example.com");
  db.prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?)").run("cursorAuth/accessToken", "old-token");
  db.prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?)").run("keep-me", "yes");
  db.close();

  const readBack = await readLiveSession(nodePath, worker, dbPath);
  assert(readBack["cursorAuth/cachedEmail"] === "old@example.com", "read email");
  await writeLiveSession(nodePath, worker, dbPath, {
    "cursorAuth/cachedEmail": "new@example.com",
    "cursorAuth/accessToken": "new-token",
    "cursorAuth/refreshToken": "new-refresh",
  });
  const after = await readLiveSession(nodePath, worker, dbPath);
  assert(after["cursorAuth/cachedEmail"] === "new@example.com", "swapped email");
  assert(after["cursorAuth/accessToken"] === "new-token", "swapped token");
  assert(after["cursorAuth/refreshToken"] === "new-refresh", "refresh written");
  const check = new DatabaseSync(dbPath, { readOnly: true });
  const kept = check.prepare("SELECT value FROM ItemTable WHERE key = ?").get("keep-me");
  check.close();
  const keptText = typeof kept.value === "string" ? kept.value : Buffer.from(kept.value).toString("utf8");
  assert(keptText === "yes", "unrelated keys stay");

  const backupId = store.writeBackup(readBack, { email: "old@example.com", label: "切换前" });
  assert(store.readBackup(backupId)?.["cursorAuth/cachedEmail"] === "old@example.com", "backup");

  const idB = accountIdForEmail("b@example.com");
  store.upsert(
    {
      id: idB,
      label: "乙",
      email: "b@example.com",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      "cursorAuth/cachedEmail": "b@example.com",
      "cursorAuth/accessToken": "token-b",
    }
  );
  const sessions = new SessionService(store, nodePath, worker, dbPath);
  await sessions.switchTo(idB);
  const switched = await readLiveSession(nodePath, worker, dbPath);
  assert(switched["cursorAuth/cachedEmail"] === "b@example.com", "switched to B");
  assert(switched["cursorAuth/accessToken"] === "token-b", "B token");
  assert(store.readPending()?.email === "b@example.com", "pending after switch");
  const newest = store.listBackups()[0];
  assert(store.readBackup(newest.id)?.["cursorAuth/cachedEmail"] === "new@example.com", "pre-switch backup");
  await sessions.restoreBackup(newest.id);
  const restored = await readLiveSession(nodePath, worker, dbPath);
  assert(restored["cursorAuth/cachedEmail"] === "new@example.com", "restored previous login");
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const syntax = spawnSync(process.execPath, ["--check", worker], { encoding: "utf8" });
assert(syntax.status === 0, syntax.stderr || "worker syntax");

const fakeInstall = mkdtempSync(path.join(tmpdir(), "cam-cursor-"));
try {
  const appRoot = path.join(fakeInstall, "resources", "app");
  const bin = path.join(appRoot, "bin");
  mkdirSync(bin, { recursive: true });
  const fakeCli = path.join(bin, "cursor.cmd");
  writeFileSync(fakeCli, "@echo off\r\n");
  writeFileSync(path.join(fakeInstall, "Cursor.exe"), "");
  assert(findCursorCli({ appRoot }) === fakeCli, "cursor cli from appRoot");
  assert(
    findCursorCli({ execPath: path.join(fakeInstall, "Cursor.exe") }) === fakeCli,
    "cursor cli from execPath"
  );
} finally {
  rmSync(fakeInstall, { recursive: true, force: true });
}

const liveCli = findCursorCli();
assert(typeof liveCli === "string" && liveCli.length > 0, "live cursor cli");

const sealed = sealAuthToken("unit-token-value");
assert(openAuthToken(sealed) === "unit-token-value", "token seal roundtrip");
assert(openAuthToken("plain-token") === "plain-token", "plaintext token");

console.log("self-check ok");
