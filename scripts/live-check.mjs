import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { cursorStateDbPath } = require("../out/accountStore.js");
const { formatReset, formatTokens } = require("../out/format.js");
const { readLiveSession } = require("../out/sqliteClient.js");
const { fetchAccountUsage } = require("../out/usageClient.js");

const root = path.dirname(fileURLToPath(import.meta.url));
const worker = path.join(root, "..", "out", "sqliteWorker.js");
const session = await readLiveSession(process.execPath, worker, cursorStateDbPath());
const email = session["cursorAuth/cachedEmail"] || "";
const accessToken = session["cursorAuth/accessToken"];
if (!email || !accessToken) {
  console.log("live-check: no signed-in account");
  process.exit(1);
}
const result = await fetchAccountUsage(accessToken, session["cursorAuth/refreshToken"]);
const usage = result.usage;
console.log(JSON.stringify({
  email,
  planName: usage.planName || null,
  membershipType: usage.membershipType || session["cursorAuth/stripeMembershipType"] || null,
  percentUsed: usage.percentUsed ?? null,
  resetAt: usage.resetAt ? new Date(usage.resetAt).toISOString() : null,
  resetText: formatReset(usage.resetAt),
  usagePeriod: usage.usagePeriod || null,
  inputTokens: formatTokens(usage.inputTokens),
  outputTokens: formatTokens(usage.outputTokens),
  displayMessage: usage.displayMessage || null,
  error: usage.error || null,
  refreshed: result.refreshed,
}, null, 2));
if (usage.error) {
  process.exit(1);
}
