import { NextResponse, type NextRequest } from "next/server";

const DEV_ACCESS_TOKEN = "nerva-local-dev";

function configuredAccessToken() {
  const token = process.env.NERVA_ACCESS_TOKEN || "";
  if (process.env.NODE_ENV === "production") return token.length >= 32 ? token : "";
  return token || DEV_ACCESS_TOKEN;
}

export function accessTokenHint() {
  return process.env.NERVA_ACCESS_TOKEN ? "configured" : process.env.NODE_ENV === "production" ? "missing" : DEV_ACCESS_TOKEN;
}

export function hasDataAccess(request: NextRequest | Request) {
  const expected = configuredAccessToken();
  if (!expected) return false;
  const url = new URL(request.url);
  // URL credentials leak through request logs, copied links and browser history.
  const queryToken = process.env.NODE_ENV !== "production" ? url.searchParams.get("token")?.trim() : undefined;
  if (queryToken && queryToken === expected) return true;
  const headerToken = request.headers.get("x-nerva-token")?.trim();
  if (headerToken && headerToken === expected) return true;
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return Boolean(bearer && bearer === expected);
}

const mockPerson = {
  name: "Demo contact",
  role: "Preview mode",
  initials: "DC",
  color: "#10a37f"
};

const mockInbox = [
  {
    id: "mock-demo-inbox-1",
    group: "decide",
    source: "lark",
    from: mockPerson,
    subject: "Demo: customer asks for next steps",
    summary: "This is preview data. Add ?token=... to the URL to unlock real connector data.",
    action: "Review the request and decide whether to draft a reply.",
    risk: "medium",
    when: "demo",
    tags: ["Demo", "Lark"],
    needsDraft: true,
    needsDecision: true,
    connectorContext: {
      sourceMode: "demo",
      sender: "Demo contact",
      chatType: "direct"
    }
  },
  {
    id: "mock-demo-rss-1",
    group: "later",
    source: "rss",
    from: null,
    subject: "Demo: RSS article ready to read",
    summary: "A sample RSS item shown while real data access is locked.",
    action: "Open source when authenticated.",
    risk: "low",
    when: "demo",
    tags: ["Demo", "RSS"],
    externalUrl: "https://example.com"
  }
];

const mockTasks = [
  {
    id: "mock-task-1",
    title: "Demo task from an inbox item",
    status: "todo",
    priority: "medium",
    source: "lark",
    next: "Authenticate with token to load real tasks.",
    due: "Demo"
  }
];

const mockConnectors = [
  { id: "email", label: "Email", status: "pending", scopes: ["demo-forwarding"] },
  { id: "lark", label: "Feishu / Lark CLI", status: "pending", scopes: ["demo-local-cli"] },
  { id: "rss", label: "RSS", status: "pending", scopes: ["demo-read-only"] },
  { id: "wechat", label: "WeChat via ChuAPI", status: "coming_soon", scopes: ["demo-coming-soon"] }
];

const mockActivity = [
  {
    id: "mock-audit-1",
    action: "demo_mode",
    risk: "low",
    detail: "Real activity is hidden until a valid token is supplied.",
    approval: "none",
    when: "demo"
  }
];

function json(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("cache-control", "no-store");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-content-type-options", "nosniff");
  return NextResponse.json(data, { ...init, headers });
}

function mockConnectorStatus(provider: string) {
  const account = mockConnectors.find((connector) => connector.id === provider);
  if (!account) return undefined;
  return {
    ...account,
    provider,
    mode: "demo",
    readiness: {
      access: {
        status: "blocked",
        label: "Token required",
        reason: "Real connector status is hidden in preview mode.",
        remediation: "Open the app with ?token=<NERVA_ACCESS_TOKEN>."
      }
    },
    configSummary: {
      mode: "demo"
    },
    setup: {
      setupType: provider === "email" ? "email_forwarding" : provider === "lark" ? "local_cli" : provider === "rss" ? "feed_config" : "coming_soon",
      mode: "demo"
    }
  };
}

function mockDetail(id: string) {
  const item = mockInbox.find((entry) => entry.id === id) ?? mockInbox[0];
  return {
    ...item,
    id,
    thread: [
      {
        id: `${id}-thread-1`,
        authorName: item.from?.name ?? item.source.toUpperCase(),
        body: item.summary,
        createdAt: new Date(0).toISOString()
      }
    ],
    agentRuns: [],
    approvals: item.risk === "low" ? [] : [{ id: "mock-approval", status: "pending", kind: "external_action", description: item.action }]
  };
}

export function unauthorizedApiResponse(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return json({ error: configuredAccessToken() ? "Authentication required" : "Access is not configured" }, {
      status: configuredAccessToken() ? 401 : 503
    });
  }
  const { pathname } = request.nextUrl;
  if (request.method !== "GET") {
    return json({
      error: "Token required",
      mode: "demo",
      detail: "Mutations are disabled without ?token=<NERVA_ACCESS_TOKEN>."
    }, { status: 401 });
  }

  if (pathname === "/api/inbox") return json(mockInbox);
  const inboxMatch = pathname.match(/^\/api\/inbox\/([^/]+)$/);
  if (inboxMatch) return json(mockDetail(decodeURIComponent(inboxMatch[1])));
  if (pathname === "/api/tasks") return json(mockTasks);
  if (pathname === "/api/activity") return json(mockActivity);
  if (pathname === "/api/connectors") return json(mockConnectors);
  const statusMatch = pathname.match(/^\/api\/connectors\/([^/]+)\/status$/);
  if (statusMatch) {
    const status = mockConnectorStatus(decodeURIComponent(statusMatch[1]));
    return status ? json(status) : json({ error: "Connector provider not found" }, { status: 404 });
  }
  if (pathname === "/api/bridge/status") {
    return json({
      bridgeId: "demo-bridge",
      status: "demo",
      transport: "none",
      capabilities: {
        codexCli: { configured: false },
        localAutomation: { configured: false, mode: "not_configured", allowSend: false, worker: { online: false, staleAfterMs: 10000 }, queue: { queuedCount: 0, runningCount: 0, preparedCount: 0, completedCount: 0, failedCount: 0 }, providers: { lark: true, wechat: true } }
      }
    });
  }
  if (pathname === "/api/memory") {
    return json({
      rules: [{ id: "mock-rule", kind: "demo", text: "Real memory is hidden until token access is granted." }],
      policyRules: []
    });
  }
  if (pathname === "/api/local-automation/runs") {
    return json({ runs: [], queuedCount: 0, runningCount: 0, preparedCount: 0, completedCount: 0, failedCount: 0 });
  }
  const localRunMatch = pathname.match(/^\/api\/local-automation\/runs\/([^/]+)$/);
  if (localRunMatch) return json({ error: "Local automation run not found in demo mode" }, { status: 404 });
  const agentRunMatch = pathname.match(/^\/api\/agent\/runs\/([^/]+)$/);
  if (agentRunMatch) return json({ error: "Agent run not found in demo mode" }, { status: 404 });
  return json({
    error: "Token required",
    mode: "demo",
    detail: "This API route does not expose preview data."
  }, { status: 401 });
}
