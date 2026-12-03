const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const response = await fetch(`${baseUrl}/api/activity`);
const activity = await response.json();

if (!response.ok) {
  throw new Error(`/api/activity returned ${response.status}: ${JSON.stringify(activity)}`);
}

assert(Array.isArray(activity), "/api/activity should return an array");

const demoIds = new Set(["a1", "a2", "a3", "a4"]);
const leaked = activity.filter((entry) => demoIds.has(entry.id));

assert(leaked.length === 0, `activity should not expose demo seed audit entries: ${leaked.map((entry) => `${entry.id}:${entry.action}`).join(", ")}`);

console.log(`activity real-state smoke passed: ${activity.length} live event(s)`);
