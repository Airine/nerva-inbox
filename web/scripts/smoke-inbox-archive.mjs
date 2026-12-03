const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
const feedUrl = process.env.NERVA_RSS_URL ?? "http://x.imwsl.com/rss.xml";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, init) {
  const response = await fetch(`${baseUrl}${path}`, init);
  if (response.status === 204) return null;
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

let inboxBefore = await request("/api/inbox");
if (!inboxBefore.some((entry) => entry.source === "rss")) {
  await request("/api/connectors/rss/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ feeds: [{ url: feedUrl }] })
  });
  await request("/api/connectors/rss/sync", { method: "POST" });
  inboxBefore = await request("/api/inbox");
}
const item = inboxBefore.find((entry) => entry.source === "rss") ?? inboxBefore[0];
assert(item?.id, "expected at least one inbox item to archive");

const response = await fetch(`${baseUrl}/api/inbox/${item.id}/archive`, { method: "POST" });
assert(response.status === 204, `archive should return 204, got ${response.status}`);

const inboxAfter = await request("/api/inbox");
assert(!inboxAfter.some((entry) => entry.id === item.id), "archived item should be removed from inbox API");

const activity = await request("/api/activity");
const archiveAudit = activity.find((entry) => entry.action === "archive" && (entry.ref ?? entry.referenceId) === item.id);
assert(archiveAudit, "archive should write an audit entry linked to the inbox item");
assert(archiveAudit.detail.includes(item.subject), "archive audit should name the archived item");

console.log(`inbox archive smoke passed: ${item.subject}`);
