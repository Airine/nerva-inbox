const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const response = await fetch(`${baseUrl}/api/inbox`);
const inbox = await response.json();

if (!response.ok) {
  throw new Error(`/api/inbox returned ${response.status}: ${JSON.stringify(inbox)}`);
}

assert(Array.isArray(inbox), "/api/inbox should return an array");

const demoIds = new Set(["m1", "m2", "m3", "m4", "m5"]);
const leaked = inbox.filter((item) => demoIds.has(item.id));

assert(leaked.length === 0, `inbox should not expose demo seed messages: ${leaked.map((item) => `${item.id}:${item.subject}`).join(", ")}`);

console.log(`inbox real-state smoke passed: ${inbox.length} live item(s)`);
