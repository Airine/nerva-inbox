const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const response = await fetch(`${baseUrl}/api/tasks`);
const tasks = await response.json();

if (!response.ok) {
  throw new Error(`/api/tasks returned ${response.status}: ${JSON.stringify(tasks)}`);
}

assert(Array.isArray(tasks), "/api/tasks should return an array");

const demoIds = new Set(["T-201", "T-202", "T-203", "T-204", "T-205", "T-206", "T-207"]);
const leaked = tasks.filter((task) => demoIds.has(task.id));

assert(leaked.length === 0, `tasks should not expose demo seed tasks: ${leaked.map((task) => `${task.id}:${task.title}`).join(", ")}`);

console.log(`tasks real-state smoke passed: ${tasks.length} live task(s)`);
