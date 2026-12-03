const configuredBaseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
const accessToken = process.env.NERVA_ACCESS_TOKEN || (process.env.NODE_ENV === "production" ? "" : "nerva-local-dev");

function apiUrl(path) {
  const url = new URL(path, configuredBaseUrl);
  if (accessToken) url.searchParams.set("token", accessToken);
  return url.toString();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const response = await fetch(apiUrl("/api/agent/runs"), {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    prompt: "Return exactly: Nerva runtime smoke",
    context: { purpose: "smoke" }
  })
});

const body = await response.json();
assert(response.status === 202, `agent run should return 202, got ${response.status}`);
assert(body.id, "agent run should include an id");
assert(body.status === "completed", body.error || `agent run should complete through Codex, got ${body.status}`);
assert(body.runtime === "codex_cli", `agent run must report codex_cli runtime, got ${body.runtime}`);
assert(typeof body.output === "string" && body.output.length > 0, "agent run should include Codex-generated output");
assert(!body.output.includes("Thanks for this. My read is"), "agent run output must not be a local draft template");
assert(!body.output.includes("Queued Codex run"), "agent run output should not be the old queued stub");

console.log("agent runtime smoke passed");
