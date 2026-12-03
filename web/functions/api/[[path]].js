const mockPerson = { name: "Demo contact", role: "Preview mode", initials: "DC", color: "#10a37f" };
const mockInbox = [
  {
    id: "mock-demo-inbox-1",
    group: "decide",
    source: "lark",
    from: mockPerson,
    subject: "Demo: customer asks for next steps",
    summary: "This is preview data. Add ?token=... to the URL to unlock real connector data when an origin is configured.",
    action: "Review the request and decide whether to draft a reply.",
    risk: "medium",
    when: "demo",
    tags: ["Demo", "Lark"],
    needsDraft: true,
    needsDecision: true,
    connectorContext: { sourceMode: "demo", sender: "Demo contact", chatType: "direct" }
  },
  {
    id: "mock-demo-rss-1",
    group: "later",
    source: "rss",
    from: null,
    subject: "Demo: RSS article ready to read",
    summary: "A sample RSS item shown while real data access is locked or no origin is configured.",
    action: "Open source when authenticated.",
    risk: "low",
    when: "demo",
    tags: ["Demo", "RSS"],
    externalUrl: "https://example.com"
  }
];
const mockTasks = [{ id: "mock-task-1", title: "Demo task from an inbox item", status: "todo", priority: "medium", source: "lark", next: "Authenticate with token to load real tasks.", due: "Demo" }];
const mockConnectors = [
  { id: "email", label: "Email", status: "pending", scopes: ["demo-forwarding"] },
  { id: "lark", label: "Feishu / Lark CLI", status: "pending", scopes: ["demo-local-cli"] },
  { id: "rss", label: "RSS", status: "pending", scopes: ["demo-read-only"] },
  { id: "wechat", label: "WeChat via ChuAPI", status: "coming_soon", scopes: ["demo-coming-soon"] }
];
const mockActivity = [{ id: "mock-audit-1", action: "demo_mode", risk: "low", detail: "Real activity is hidden until a valid token is supplied and NERVA_API_ORIGIN is configured.", approval: "none", when: "demo" }];

function json(data, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-content-type-options", "nosniff");
  return new Response(JSON.stringify(data), { ...init, headers });
}

function hasAccess(request, env) {
  const expected = env.NERVA_ACCESS_TOKEN;
  if (!expected || expected.length < 32) return false;
  const headerToken = request.headers.get("x-nerva-token")?.trim();
  if (headerToken && headerToken === expected) return true;
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return Boolean(bearer && bearer === expected);
}

function mockConnectorStatus(provider) {
  const account = mockConnectors.find((connector) => connector.id === provider);
  if (!account) return undefined;
  return {
    ...account,
    provider,
    mode: "demo",
    readiness: { access: { status: "blocked", label: "Token or origin required", reason: "Real connector status is hidden unless a valid token and API origin are configured." } },
    configSummary: { mode: "demo" },
    setup: { setupType: provider === "email" ? "email_forwarding" : provider === "lark" ? "local_cli" : provider === "rss" ? "feed_config" : "coming_soon", mode: "demo" }
  };
}

function mockDetail(id) {
  const item = mockInbox.find((entry) => entry.id === id) || mockInbox[0];
  return { ...item, id, thread: [{ id: `${id}-thread-1`, authorName: item.from?.name || item.source.toUpperCase(), body: item.summary, createdAt: new Date(0).toISOString() }], agentRuns: [], approvals: item.risk === "low" ? [] : [{ id: "mock-approval", status: "pending", kind: "external_action", description: item.action }] };
}

function demoResponse(pathname, method, tokenAccepted, hasOrigin) {
  const demoHeaders = { "x-nerva-mode": tokenAccepted ? (hasOrigin ? "origin-unreachable" : "token-ok-no-origin") : "demo" };
  if (method !== "GET") return json({ error: "Token required or origin not configured", mode: "demo", detail: "Mutations are disabled on Cloudflare preview unless NERVA_API_ORIGIN is configured." }, { status: tokenAccepted ? 503 : 401, headers: demoHeaders });
  if (pathname === "/api/inbox") return json(mockInbox, { headers: demoHeaders });
  const inboxMatch = pathname.match(/^\/api\/inbox\/([^/]+)$/);
  if (inboxMatch) return json(mockDetail(decodeURIComponent(inboxMatch[1])), { headers: demoHeaders });
  if (pathname === "/api/tasks") return json(mockTasks, { headers: demoHeaders });
  if (pathname === "/api/activity") return json(mockActivity, { headers: demoHeaders });
  if (pathname === "/api/connectors") return json(mockConnectors, { headers: demoHeaders });
  const statusMatch = pathname.match(/^\/api\/connectors\/([^/]+)\/status$/);
  if (statusMatch) {
    const status = mockConnectorStatus(decodeURIComponent(statusMatch[1]));
    return status ? json(status, { headers: demoHeaders }) : json({ error: "Connector provider not found" }, { status: 404, headers: demoHeaders });
  }
  if (pathname === "/api/bridge/status") return json({ bridgeId: "demo-bridge", status: "demo", transport: "none", capabilities: { codexCli: { configured: false }, localAutomation: { configured: false, mode: "not_configured", allowSend: false, worker: { online: false, staleAfterMs: 10000 }, queue: { queuedCount: 0, runningCount: 0, preparedCount: 0, completedCount: 0, failedCount: 0 }, providers: { lark: true, wechat: true } } } }, { headers: demoHeaders });
  if (pathname === "/api/memory") return json({ rules: [{ id: "mock-rule", kind: "demo", text: "Real memory is hidden until token access and origin are configured." }], policyRules: [] }, { headers: demoHeaders });
  if (pathname === "/api/local-automation/runs") return json({ runs: [], queuedCount: 0, runningCount: 0, preparedCount: 0, completedCount: 0, failedCount: 0 }, { headers: demoHeaders });
  return json({ error: "Token required", mode: "demo", detail: "This API route does not expose preview data." }, { status: 401, headers: demoHeaders });
}

async function proxyToOrigin(request, env) {
  const origin = env.NERVA_API_ORIGIN;
  if (!origin) return null;
  const configuredOrigin = new URL(origin);
  if (configuredOrigin.protocol !== "https:" || configuredOrigin.username || configuredOrigin.password) {
    throw new Error("API origin must be HTTPS without URL credentials");
  }
  const sourceUrl = new URL(request.url);
  sourceUrl.searchParams.delete("token");
  const targetUrl = new URL(`${sourceUrl.pathname}${sourceUrl.search}`, configuredOrigin);
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("referer");
  headers.set("host", targetUrl.host);
  const response = await fetch(targetUrl, { method: request.method, headers, body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body, redirect: "manual", signal: AbortSignal.timeout(30_000) });
  // Do not let an origin redirect leak credentials or silently move mutations.
  if (response.status >= 300 && response.status < 400) return json({ error: "Unexpected API redirect" }, { status: 502 });
  const responseHeaders = new Headers(response.headers);
  responseHeaders.set("cache-control", "no-store");
  responseHeaders.set("referrer-policy", "no-referrer");
  responseHeaders.set("x-content-type-options", "nosniff");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: responseHeaders });
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const tokenAccepted = hasAccess(request, env);
  if (!env.NERVA_ACCESS_TOKEN || env.NERVA_ACCESS_TOKEN.length < 32) return json({ error: "Access is not configured" }, { status: 503 });
  if (!tokenAccepted) return json({ error: "Authentication required" }, { status: 401 });
  if (!env.NERVA_API_ORIGIN) return json({ error: "API origin is not configured" }, { status: 503 });
  if (tokenAccepted && env.NERVA_API_ORIGIN) {
    try {
      return await proxyToOrigin(request, env);
    } catch {
      return json({ error: "API origin unavailable" }, { status: 502 });
    }
  }
  return json({ error: "API unavailable" }, { status: 503 });
}
