import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
const feedUrl = process.env.NERVA_RSS_URL ?? "http://x.imwsl.com/rss.xml";
const tmp = await mkdtemp(join(tmpdir(), "nerva-rss-codex-"));
const codexLog = join(tmp, "codex-summary.log");
const codexCliPath = join(tmp, "codex");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, init) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

const setup = await request("/api/connectors/rss/connect", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ feeds: [{ url: "http://127.0.0.1:9/rss.xml" }] })
});
assert(setup.provider === "rss", `unexpected setup provider ${setup.provider}`);

const badSync = await fetch(`${baseUrl}/api/connectors/rss/sync`, { method: "POST" });
assert(badSync.status >= 400, `unreachable RSS feed should not sync successfully, got ${badSync.status}`);
const badInbox = await request("/api/inbox");
assert(!badInbox.some((item) => item.source === "rss" && /LLM-as-judge|calibration papers/i.test(item.subject)), "failed RSS sync should not create demo seed articles");

try {
  await writeFile(codexCliPath, `#!/usr/bin/env node
const { writeFileSync, appendFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(codexLog)}, args.join(" ") + "\\n");
const outIndex = args.indexOf("--output-last-message");
const outputPath = outIndex >= 0 ? args[outIndex + 1] : "";
const markdown = [
  "## 核心判断",
  "这是一篇由 Codex CLI 生成的结构化 RSS 摘要。",
  "",
  "## 关键点",
  "- 技术栈围绕 React、TypeScript 和 Cloudflare 展开。",
  "- 原文需要保留完整上下文，而不是只看 feed 摘要。",
  "",
  "## 建议动作",
  "- 保存到稍后阅读，并打开原文核对细节。"
].join("\\n");
if (outputPath) writeFileSync(outputPath, markdown);
console.log(JSON.stringify({ type: "final", message: markdown }));
`, "utf8");
  await chmod(codexCliPath, 0o755);

  const liveSetup = await request("/api/connectors/rss/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ feeds: [{ url: feedUrl }], codexCliPath })
  });
  assert(liveSetup.provider === "rss", `unexpected setup provider ${liveSetup.provider}`);
  assert(liveSetup.configSummary?.feeds?.[0]?.url === feedUrl, "rss setup should store the live feed URL");
  assert(liveSetup.configSummary?.summaryProvider === "codex_cli", "rss setup should expose Codex CLI summary provider");

  const configuredInbox = await request("/api/inbox");
  const configuredRSSItems = configuredInbox.filter((item) => item.source === "rss");
  assert(!configuredRSSItems.some((item) => /LLM-as-judge|calibration papers/i.test(item.subject)), "rss connect should clear demo seed articles before live sync");

  const sync = await request("/api/connectors/rss/sync", { method: "POST" });
assert(sync.provider === "rss", `unexpected sync provider ${sync.provider}`);
assert(sync.workerOutput?.sourceItem?.sourceKind === "feed_item", "rss sync should create a feed source item");
assert(sync.workerOutput?.normalizedInboxItem?.source === "rss", "rss sync should create an RSS inbox item");
assert(Array.isArray(sync.workerOutput?.normalizedInboxItems), "rss sync should expose all normalized feed items");
assert(sync.workerOutput.normalizedInboxItems.length >= 3, `rss sync should ingest multiple feed items, got ${sync.workerOutput.normalizedInboxItems.length}`);
assert(sync.workerOutput?.normalizedInboxItem?.subject, "rss sync should preserve a feed item title");
assert(sync.workerOutput.normalizedInboxItem.externalUrl === "https://x-news.pages.dev/2026/06/14/1/", "rss sync should preserve the original item URL");
assert(/^##\s+/m.test(sync.workerOutput.normalizedInboxItem.summary), "rss summary should be structured Markdown from Codex CLI");
assert(sync.workerOutput.normalizedInboxItem.summary.includes("## 关键点"), "rss summary should include structured sections");
assert(!/&quot;|<\/?[a-z][\s\S]*>/i.test(sync.workerOutput.normalizedInboxItem.summary), "rss summary should be cleaned for display");
assert(/^connector_sync/.test(sync.workerOutput?.auditLog?.action ?? ""), "rss sync should audit the connector run");

const status = await request("/api/connectors/rss/status");
assert(status.configSummary?.feeds?.[0]?.url === feedUrl, "rss status should expose configured feed URL");
assert(status.configSummary?.lastItem?.title === sync.workerOutput.normalizedInboxItem.subject, "rss status should expose the latest synced item");

const inbox = await request("/api/inbox");
const rssItems = inbox.filter((item) => item.source === "rss");
assert(rssItems.some((item) => item.id === sync.workerOutput.normalizedInboxItem.id), "inbox should include the live synced RSS item");
assert(rssItems.length >= 3, `inbox should include multiple live RSS items, got ${rssItems.length}`);
for (const expected of ["SaaS 技术栈 2026", "打造病毒式产品的 32 个原则", "2026年6月：我所知的每个Agentic Engineering技巧"]) {
  assert(rssItems.some((item) => item.subject === expected), `inbox missing RSS feed item: ${expected}`);
}
assert(!rssItems.some((item) => /LLM-as-judge|calibration papers/i.test(item.subject)), "rss inbox should not include demo seed articles after live sync");

const detail = await request(`/api/inbox/${sync.workerOutput.normalizedInboxItem.id}`);
assert(detail.id === sync.workerOutput.normalizedInboxItem.id, "detail API should return the live RSS item");
assert(detail.thread?.[0]?.body, "detail API should expose the RSS original text");
assert(detail.thread[0].body !== sync.workerOutput.normalizedInboxItem.summary, "RSS original text should not duplicate the summary");
assert(detail.thread[0].body.includes("React") || detail.thread[0].body.includes("TypeScript"), "RSS original text should preserve article substance");
assert(detail.thread[0].body.length >= 400, `RSS original text should expose fuller source text, got ${detail.thread[0].body.length} chars`);
assert(detail.thread[0].body.includes("[Source page](https://x-news.pages.dev/2026/06/14/1/)"), "RSS original text should expose source links as Markdown links");
assert(/\[前往原文\s*→]\(https:\/\/x\.com\/MonisAzeem\/status\//.test(detail.thread[0].body), "RSS original text should preserve feed links as Markdown links");
assert(detail.externalUrl === sync.workerOutput.normalizedInboxItem.externalUrl, "detail API should expose the RSS item source URL");

const activity = await request("/api/activity");
const rssAudit = activity.find((entry) => entry.id === sync.workerOutput.auditLog.id);
assert(rssAudit, "activity should include the RSS sync audit entry");
assert((rssAudit.ref ?? rssAudit.referenceId) === sync.workerOutput.normalizedInboxItem.id, "RSS sync audit should link back to the live inbox item");
assert(rssAudit.detail.includes(sync.workerOutput.normalizedInboxItem.subject), "RSS sync audit should name the live feed item");

  const codexLogText = await import("node:fs/promises").then(({ readFile }) => readFile(codexLog, "utf8"));
  assert(codexLogText.includes("exec"), "RSS sync should call Codex CLI exec for summary generation");

  console.log(`rss live smoke passed: ${sync.workerOutput.normalizedInboxItem.subject}`);
} finally {
  await rm(tmp, { recursive: true, force: true });
}
