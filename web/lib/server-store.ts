import { connectors } from "./data";
import type { ActionLedgerAction, ActionLedgerEntry, Activity, Connector, ConnectorAccount, Message, Risk, Task } from "./types";
import { CodexRuntimeProvider } from "./providers/runtime-provider";
import { execFile, spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Socket } from "node:net";
import { connect as tlsConnect, type TLSSocket } from "node:tls";
import { promisify } from "node:util";
import { DurableState } from "./durable-state";
import { fetchPublicText, validatePublicURL } from "./safe-fetch";

const execFileAsync = promisify(execFile);
const DEFAULT_RSS_FEED_URL = process.env.NERVA_RSS_URL ?? "http://x.imwsl.com/rss.xml";
const DEFAULT_RSS_FEED_TITLE = process.env.NERVA_RSS_TITLE ?? "老卫的X日报";
const DEFAULT_CODEX_CLI_PATH = process.env.NERVA_CODEX_CLI_PATH ?? "codex";
const DEFAULT_LARK_CALENDAR_WINDOW_DAYS = Number(process.env.NERVA_LARK_CALENDAR_WINDOW_DAYS ?? 7);
const DEFAULT_DATABASE_URL = process.env.DATABASE_URL ?? "postgres://localhost:5432/nerva_inbox";
const POSTGRES_ENABLED = process.env.NERVA_DISABLE_POSTGRES !== "1";
const PRODUCTION = process.env.NODE_ENV === "production";

function externalWritesBlocked() {
  // External sends have not passed real-account acceptance for this release.
  return PRODUCTION;
}

function secretMatches(actual: string | null | undefined, expected: string | undefined) {
  if (!actual || !expected) return false;
  if (PRODUCTION && expected.length < 32) return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type Approval = {
  id: string;
  kind: "draft" | "external_action";
  status: "pending" | "approved" | "rejected";
  description: string;
  createdAt: string;
  actionId?: string;
  decidedBy?: string;
  decidedAt?: string;
  payloadHash?: string;
};

export type AgentRun = {
  id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  prompt: string;
  context: Record<string, unknown>;
  bridgeId?: string;
  runtime?: "codex_cli";
  output?: string;
  error?: string;
  traceRef?: string;
  createdAt: string;
  completedAt?: string;
};

export type ConnectorActionOverride = {
  payload?: Record<string, string>;
};

type LocalAutomationKind = "lark_desktop_send" | "wechat_desktop_send";

export type LocalAutomationFallback = {
  kind: LocalAutomationKind;
  provider: "lark" | "wechat";
  actionId?: string;
  idempotencyKey?: string;
  reason: string;
  label: string;
  bridgeRequired: true;
  skill: "local_desktop_messaging";
  target: {
    chatId?: string;
    userId?: string;
    chatType?: string;
    displayName?: string;
    inboxItemId?: string;
  };
  payload: {
    text: string;
  };
  instructions: string[];
};

type LocalAutomationRun = {
  id: string;
  status: "requires_local_bridge" | "queued_for_bridge" | "running" | "prepared" | "completed" | "failed";
  fallback: LocalAutomationFallback;
  prepareOnly?: boolean;
  actionId?: string;
  idempotencyKey?: string;
  providerResultId?: string;
  error?: string;
  workerOutput?: unknown;
  createdAt: string;
  completedAt?: string;
};

type LocalAutomationCapability = {
  configured: boolean;
  command?: string;
  allowSend: boolean;
  mode: "not_configured" | "disabled" | "ready";
  preflight?: LocalAutomationPreflight;
  worker: {
    online: boolean;
    executor?: string;
    allowSend?: boolean;
    lastSeenAt?: string;
    lastPollAt?: string;
    lastRunId?: string;
    staleAfterMs: number;
  };
  queue: {
    queuedCount: number;
    runningCount: number;
    preparedCount: number;
    completedCount: number;
    failedCount: number;
  };
  providers: {
    lark: true;
    wechat: true;
  };
};

type LocalAutomationPreflightCheck = {
  id?: string;
  status?: string;
  label?: string;
  remediation?: string;
};

type LocalAutomationPreflight = {
  status?: string;
  allowSend?: boolean;
  error?: string;
  checks?: LocalAutomationPreflightCheck[];
};

export type ConnectorSyncOptions = {
  kind?: "default" | "calendar";
  strict?: boolean;
  start?: string;
  end?: string;
};

type LarkAuthScopeKind = "calendar_read" | "calendar_write" | "im_read" | "im_send" | "mail_read";

const LARK_MAIL_READ_SCOPE = "mail:user_mailbox.message:readonly mail:user_mailbox.message.address:read mail:user_mailbox.message.subject:read mail:user_mailbox.message.body:read";

type ConnectorAuthAction = {
  provider: "lark";
  label: string;
  endpoint: "/api/connectors/lark/auth";
  method: "POST";
  scopeKind: LarkAuthScopeKind;
  body: {
    scopeKind: LarkAuthScopeKind;
  };
};

type ConnectorReadinessItem = {
  status: "ready" | "blocked" | "unknown";
  label: string;
  optional?: boolean;
  reason?: string;
  command?: string;
  missing?: string[];
  remediation?: string;
  authAction?: ConnectorAuthAction;
};

type ConnectorReadiness = Record<string, ConnectorReadinessItem>;

export type MemoryState = {
  rules: Array<{ id: string; kind: string; text: string }>;
  policyRules: Array<{ id: string; trigger: string; outcome: string }>;
};

type ConnectorRuntimeState = {
  cursor: string;
  lastSyncStatus: "idle" | "running" | "succeeded" | "failed";
  lastError?: string;
  lastSyncedAt?: string;
  runCount: number;
  recentRuns?: ConnectorRunRecord[];
  setup?: ConnectorSetupState;
};

type ConnectorRunRecord = {
  id: string;
  provider: Connector;
  status: "skipped" | "succeeded" | "failed";
  cursorBefore: string;
  cursorAfter: string;
  itemCount: number;
  error?: string;
  startedAt: string;
  finishedAt: string;
};

type ConnectorAction = {
  id: string;
  provider: Connector;
  status: "waiting_approval" | "ready" | "executed";
  risk: Risk;
  payload: Record<string, string | { chatId?: string }>;
  providerResultId?: string;
};

type ConnectorFixture = {
  subject: string;
  summary: string;
  action: string;
  risk: Risk;
  group: Message["group"];
  tags: string[];
  needsDraft?: boolean;
  needsDecision?: boolean;
};

type ConfiguredSyncItem = ConnectorFixture & {
  providerId: string;
  sourceKind: "feed_item" | "message" | "calendar_event";
  receivedAt?: string;
  externalUrl?: string;
  originalText?: string;
  command?: string;
  metadata?: Record<string, string>;
};

type ConnectorSetupState =
  | {
      setupType: "coming_soon";
      availability: "coming_soon";
      disabled: true;
      reason: string;
    }
  | {
      setupType: "wechat_qrcode";
      qrStatus: "not_requested" | "waiting_scan" | "scanned" | "expired" | "connected" | "error";
      expiresAt?: string;
      operationPath: string;
      imageBase64?: string;
      realProviderRequired?: boolean;
      providerExecution?: "not_implemented" | "pending" | "succeeded" | "failed";
    }
  | {
      setupType: "local_cli";
      bridgeRequired: true;
      capabilityCheck: string;
      cliPath: string;
      profile?: string;
      chatId?: string;
      commands: {
        imSync: string;
        messagesSearch: string;
        chatMessagesList: string;
        sendMessage: string;
        replyMessage: string;
        calendarAgenda: string;
        calendarCreate: string;
        calendarUpdate: string;
      };
    }
  | {
      setupType: "feed_config";
      readOnly: true;
      feeds?: Array<{ url: string; title?: string }>;
      summaryProvider?: "codex_cli" | "local";
      codexCliPath?: string;
    }
  | {
      setupType: "email_forwarding";
      mode: "forwarding";
      forwardingAlias?: string;
      sourceAddress?: string;
      verificationStatus: "not_started" | "waiting_forward" | "verified" | "error";
      lastInboundAt?: string;
    }
  | {
      setupType: "local_cli_mail";
      mode: "lark_mail";
      bridgeRequired: true;
      capabilityCheck: string;
      cliPath: string;
      mailbox?: string;
    }
  | {
      setupType: "email_config";
      mode: "imap_smtp";
      supportsProvider: "gmail";
      account?: string;
      imapHost?: string;
      imapPort?: number;
      smtpHost?: string;
      smtpPort?: number;
      imapSecure?: boolean;
      smtpFrom?: string;
      smtpSecure?: boolean;
      smtpStartTls?: boolean;
      fixtureUrl?: string;
    };

const archived = new Set<string>();
const messages: Message[] = [];
const tasks: Task[] = [];
const actionLedger: ActionLedgerEntry[] = [];

function isDemoRSSMessage(message: Message) {
  return message.source === "rss" && (
    message.id === "m6" ||
    message.id === "sync-rss-1" ||
    /LLM-as-judge|calibration papers/i.test(message.subject)
  );
}

function pruneDemoRSSMessages() {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (isDemoRSSMessage(messages[index])) {
      archived.delete(messages[index].id);
      messages.splice(index, 1);
    }
  }
}

pruneDemoRSSMessages();

const connectorRuntime: Record<Connector, ConnectorRuntimeState> = {
  wechat: { cursor: "wechat_cursor_0", lastSyncStatus: "idle", runCount: 0, setup: createWechatComingSoonSetup() },
  lark: { cursor: "lark_cursor_0", lastSyncStatus: "idle", runCount: 0 },
  rss: { cursor: "rss_etag_0", lastSyncStatus: "idle", runCount: 0 },
  email: { cursor: "email_uid_0", lastSyncStatus: "idle", runCount: 0 }
};
const larkSenderNameById = new Map<string, string>();
const larkConfigStore: {
  cliPath: string;
  profile?: string;
  chatId?: string;
} = {
  cliPath: "lark-cli"
};
const larkProcessedCursorByChat = new Map<string, string>();
let larkSelfOpenId: string | undefined;
let larkSelfUnionId: string | undefined;

type LarkAuthSession = {
  id: string;
  scope: string;
  status: "pending" | "completed" | "failed";
  verificationUrl: string;
  deviceCode: string;
  command: string;
  completionCommand: string;
  startedAt: string;
  completedAt?: string;
  output?: string;
  error?: string;
};

const larkAuthSessions: LarkAuthSession[] = [];
const rssConfigStore: {
  feeds: Array<{ url: string; title?: string }>;
  seenIds: Set<string>;
  codexCliPath: string;
  summaryProvider: "codex_cli" | "local";
  lastItem?: {
    title: string;
    url: string;
    providerId: string;
    receivedAt?: string;
  };
} = {
  feeds: PRODUCTION && !process.env.NERVA_RSS_URL ? [] : [{ url: DEFAULT_RSS_FEED_URL, title: DEFAULT_RSS_FEED_TITLE }],
  seenIds: new Set(),
  codexCliPath: DEFAULT_CODEX_CLI_PATH,
  summaryProvider: "codex_cli"
};
connectorRuntime.rss.setup = { setupType: "feed_config", readOnly: true, feeds: rssConfigStore.feeds, summaryProvider: rssConfigStore.summaryProvider, codexCliPath: rssConfigStore.codexCliPath };
const emailConfigStore: {
  mode?: "forwarding" | "imap_smtp" | "lark_mail";
  account?: string;
  sourceAddress?: string;
  forwardingAlias?: string;
  verificationStatus?: "not_started" | "waiting_forward" | "verified" | "error";
  lastInboundAt?: string;
  larkCliPath?: string;
  larkMailMailbox?: string;
  imapHost?: string;
  imapPort?: number;
  imapUser?: string;
  imapPassword?: string;
  imapSecure?: boolean;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPassword?: string;
  smtpFrom?: string;
  smtpSecure?: boolean;
  smtpStartTls?: boolean;
  fixtureUrl?: string;
} = {};
const emailForwardingAliases = new Set<string>();
const emailInboundSeenIds = new Set<string>();
const wechatConfigStore: {
  finderToken?: string;
  regionId: string;
  deviceType: string;
  proxyIp?: string;
} = {
  regionId: "440000",
  deviceType: "ipad"
};
const connectorActions: Record<string, ConnectorAction> = {
  "action-wechat-pending": {
    id: "action-wechat-pending",
    provider: "wechat",
    status: "waiting_approval",
    risk: "medium",
    payload: { conversationId: "room_123", text: "Pending approval" }
  },
  "action-wechat-approved": {
    id: "action-wechat-approved",
    provider: "wechat",
    status: "ready",
    risk: "medium",
    payload: { conversationId: "room_123", text: "Approved reply" }
  },
  "action-lark-low-risk": {
    id: "action-lark-low-risk",
    provider: "lark",
    status: "ready",
    risk: "low",
    payload: { chatId: "oc_eng_oncall", text: "Acknowledged" }
  },
  "action-lark-target-chat": {
    id: "action-lark-target-chat",
    provider: "lark",
    status: "ready",
    risk: "low",
    payload: { target: { chatId: "oc_synced_thread" }, text: "Acknowledged from synced thread" }
  },
  "action-lark-calendar-pending": {
    id: "action-lark-calendar-pending",
    provider: "lark",
    status: "waiting_approval",
    risk: "medium",
    payload: {
      operation: "calendar_create",
      summary: "Customer renewal review",
      start: "2026-06-12T10:00:00+08:00",
      end: "2026-06-12T10:30:00+08:00",
      description: "Discuss renewal next steps."
    }
  },
  "action-lark-calendar-approved": {
    id: "action-lark-calendar-approved",
    provider: "lark",
    status: "ready",
    risk: "medium",
    payload: {
      operation: "calendar_create",
      summary: "Customer renewal review",
      start: "2026-06-12T10:00:00+08:00",
      end: "2026-06-12T10:30:00+08:00",
      description: "Discuss renewal next steps."
    }
  },
  "action-lark-calendar-update-pending": {
    id: "action-lark-calendar-update-pending",
    provider: "lark",
    status: "waiting_approval",
    risk: "medium",
    payload: {
      operation: "calendar_update",
      eventId: "calendar_evt_pending",
      summary: "Customer renewal review updated",
      start: "2026-06-12T10:15:00+08:00",
      end: "2026-06-12T10:45:00+08:00",
      description: "Updated renewal next steps."
    }
  },
  "action-lark-calendar-update-approved": {
    id: "action-lark-calendar-update-approved",
    provider: "lark",
    status: "ready",
    risk: "medium",
    payload: {
      operation: "calendar_update",
      eventId: "calendar_evt_1",
      summary: "Customer renewal review updated",
      start: "2026-06-12T10:15:00+08:00",
      end: "2026-06-12T10:45:00+08:00",
      description: "Updated renewal next steps."
    }
  },
  "action-email-low-risk": {
    id: "action-email-low-risk",
    provider: "email",
    status: "ready",
    risk: "low",
    payload: { to: "sergei@example.com", subject: "Scheduling", text: "Here are three slots." }
  }
};
const externalActionExecutions = new Map<string, { providerResultId: string; executedAt: string; actionId?: string }>();
const localAutomationRuns: LocalAutomationRun[] = [];
const localAutomationWorkerState: {
  lastSeenAt?: string;
  lastPollAt?: string;
  lastRunId?: string;
  executor?: string;
  preflight?: LocalAutomationPreflight;
} = {};
const bridgeDeviceTokens = new Set<string>();
const approvals: Approval[] = [
  {
    id: "approval-wechat-reply",
    kind: "external_action",
    status: "pending",
    description: "Approve WeChat reply to Lena before ChuAPI send",
    actionId: "action-wechat-pending",
    createdAt: new Date("2026-06-08T09:10:00Z").toISOString()
  },
  {
    id: "approval-term-sheet",
    kind: "external_action",
    status: "pending",
    description: "Investor/fundraise action requires owner approval",
    createdAt: new Date("2026-06-08T09:13:00Z").toISOString()
  }
];
if (PRODUCTION) {
  for (const id of Object.keys(connectorActions)) delete connectorActions[id];
  approvals.length = 0;
  for (const connector of connectors) if (connector.status === "connected") connector.status = "pending";
}
const agentRuns: AgentRun[] = [];
const auditLog: Activity[] = [];
const memory: MemoryState = {
  rules: [
    { id: "style-1", kind: "style", text: "Warm but concise. Lead with the answer, then context." },
    { id: "boundary-1", kind: "boundary", text: "Never auto-send to investors, press, legal, financial, compensation, schedule-impacting, or ambiguous actions." },
    { id: "tool-1", kind: "tool", text: "RSS is read-only. Email and Feishu can write after policy audit; WeChat writes always require approval." }
  ],
  policyRules: [
    { id: "policy-1", trigger: "low_risk_write", outcome: "auto_execute_after_audit" },
    { id: "policy-2", trigger: "medium_or_high_risk", outcome: "create_approval" },
    { id: "policy-3", trigger: "rss_write", outcome: "block" }
  ]
};

type PostgresSnapshot = {
  schemaVersion?: 1;
  connectors?: ConnectorAccount[];
  connectorRuntime?: Record<Connector, ConnectorRuntimeState>;
  connectorActions?: Record<string, ConnectorAction>;
  messages?: Message[];
  tasks?: Task[];
  archived?: string[];
  actionLedger?: ActionLedgerEntry[];
  auditLog?: Activity[];
  approvals?: Approval[];
  agentRuns?: AgentRun[];
  localAutomationRuns?: LocalAutomationRun[];
  rssConfig?: {
    feeds?: Array<{ url: string; title?: string }>;
    seenIds?: string[];
    codexCliPath?: string;
    summaryProvider?: "codex_cli" | "local";
    lastItem?: typeof rssConfigStore.lastItem;
  };
  emailConfig?: typeof emailConfigStore;
  emailForwardingAliases?: string[];
  emailInboundSeenIds?: string[];
  wechatConfig?: typeof wechatConfigStore;
  larkConfig?: typeof larkConfigStore;
  larkProcessedCursorByChat?: Array<[string, string]>;
  larkSenderNameById?: Array<[string, string]>;
  larkSelfOpenId?: string;
  larkSelfUnionId?: string;
  memory?: MemoryState;
  externalActionExecutions?: Array<[string, { providerResultId: string; executedAt: string; actionId?: string }]>;
};

let durableState: DurableState | undefined;
let postgresHydrated = false;
let postgresHydrationPromise: Promise<void> | undefined;
let postgresFlushPromise: Promise<void> | undefined;
let postgresDirty = false;

function currentPostgresSnapshot(): PostgresSnapshot {
  return {
    schemaVersion: 1,
    connectors,
    connectorRuntime,
    connectorActions,
    messages,
    tasks,
    archived: [...archived],
    actionLedger,
    auditLog,
    approvals,
    agentRuns,
    localAutomationRuns,
    rssConfig: {
      feeds: rssConfigStore.feeds,
      seenIds: [...rssConfigStore.seenIds],
      codexCliPath: rssConfigStore.codexCliPath,
      summaryProvider: rssConfigStore.summaryProvider,
      lastItem: rssConfigStore.lastItem
    },
    emailConfig: { ...emailConfigStore },
    emailForwardingAliases: [...emailForwardingAliases],
    emailInboundSeenIds: [...emailInboundSeenIds],
    wechatConfig: { ...wechatConfigStore },
    larkConfig: { ...larkConfigStore },
    larkProcessedCursorByChat: [...larkProcessedCursorByChat.entries()],
    larkSenderNameById: [...larkSenderNameById.entries()],
    larkSelfOpenId,
    larkSelfUnionId,
    memory,
    externalActionExecutions: [...externalActionExecutions.entries()]
  };
}

function replaceArrayContents<T>(target: T[], source: T[] | undefined) {
  if (!Array.isArray(source)) return;
  target.splice(0, target.length, ...source);
}

function replaceObjectContents<T extends object>(target: T, source: Partial<T> | undefined) {
  if (!source || typeof source !== "object") return;
  Object.assign(target, source);
}

function replaceRecordContents<T>(target: Record<string, T>, source: Record<string, T> | undefined) {
  if (!source || typeof source !== "object") return;
  for (const key of Object.keys(target)) {
    delete target[key];
  }
  Object.assign(target, source);
}

function replaceSetContents<T>(target: Set<T>, source: T[] | undefined, isValid: (value: unknown) => value is T) {
  if (!Array.isArray(source)) return;
  target.clear();
  for (const value of source) {
    if (isValid(value)) target.add(value);
  }
}

function replaceStringMapContents(target: Map<string, string>, source: Array<[string, string]> | undefined) {
  if (!Array.isArray(source)) return;
  target.clear();
  for (const entry of source) {
    if (Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string") {
      target.set(entry[0], entry[1]);
    }
  }
}

export async function ensurePostgresHydrated() {
  if (PRODUCTION && (!POSTGRES_ENABLED || !process.env.DATABASE_URL ||
      !/^[a-f0-9]{64}$/i.test(process.env.NERVA_STATE_ENCRYPTION_KEY ?? "") ||
      (process.env.NERVA_ACCESS_TOKEN?.length ?? 0) < 32 || process.env.NERVA_ALLOW_EXTERNAL_WRITES === "true")) {
    throw new Error("Production configuration is incomplete or unsafe");
  }
  if (!POSTGRES_ENABLED) return;
  if (postgresHydrated) { durableState!.assertHealthy(); return; }
  postgresHydrationPromise ??= (async () => {
    durableState = new DurableState(DEFAULT_DATABASE_URL, process.env.NERVA_STATE_ENCRYPTION_KEY);
    const snapshot = await durableState.load<PostgresSnapshot>();
    if (snapshot !== undefined && (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) ||
        (snapshot.schemaVersion !== undefined && snapshot.schemaVersion !== 1) ||
        !Array.isArray(snapshot.messages) || !Array.isArray(snapshot.tasks) ||
        !snapshot.connectorRuntime || typeof snapshot.connectorRuntime !== "object")) {
      throw new Error("Invalid or unsupported state snapshot; refusing to initialize an empty workspace");
    }
    if (snapshot && typeof snapshot === "object") {
      replaceArrayContents(connectors, snapshot.connectors);
      replaceRecordContents(connectorRuntime, snapshot.connectorRuntime);
      replaceRecordContents(connectorActions, snapshot.connectorActions);
      replaceArrayContents(messages, snapshot.messages);
      replaceArrayContents(tasks, snapshot.tasks);
      replaceArrayContents(actionLedger, snapshot.actionLedger);
      replaceArrayContents(auditLog, snapshot.auditLog);
      replaceArrayContents(approvals, snapshot.approvals);
      replaceArrayContents(agentRuns, snapshot.agentRuns);
      replaceArrayContents(localAutomationRuns, snapshot.localAutomationRuns);
      replaceSetContents(archived, snapshot.archived, (value): value is string => typeof value === "string");
      if (snapshot.rssConfig && typeof snapshot.rssConfig === "object") {
        if (Array.isArray(snapshot.rssConfig.feeds)) rssConfigStore.feeds = snapshot.rssConfig.feeds;
        replaceSetContents(rssConfigStore.seenIds, snapshot.rssConfig.seenIds, (value): value is string => typeof value === "string");
        if (typeof snapshot.rssConfig.codexCliPath === "string") rssConfigStore.codexCliPath = snapshot.rssConfig.codexCliPath;
        if (snapshot.rssConfig.summaryProvider === "codex_cli" || snapshot.rssConfig.summaryProvider === "local") {
          rssConfigStore.summaryProvider = snapshot.rssConfig.summaryProvider;
        }
        rssConfigStore.lastItem = snapshot.rssConfig.lastItem;
      }
      replaceObjectContents(emailConfigStore, snapshot.emailConfig);
      replaceSetContents(emailForwardingAliases, snapshot.emailForwardingAliases, (value): value is string => typeof value === "string");
      replaceSetContents(emailInboundSeenIds, snapshot.emailInboundSeenIds, (value): value is string => typeof value === "string");
      replaceObjectContents(wechatConfigStore, snapshot.wechatConfig);
      replaceObjectContents(larkConfigStore, snapshot.larkConfig);
      replaceStringMapContents(larkProcessedCursorByChat, snapshot.larkProcessedCursorByChat);
      replaceStringMapContents(larkSenderNameById, snapshot.larkSenderNameById);
      larkSelfOpenId = typeof snapshot.larkSelfOpenId === "string" ? snapshot.larkSelfOpenId : undefined;
      larkSelfUnionId = typeof snapshot.larkSelfUnionId === "string" ? snapshot.larkSelfUnionId : undefined;
      replaceObjectContents(memory, snapshot.memory);
      for (const [key, value] of snapshot.externalActionExecutions ?? []) externalActionExecutions.set(key, value);
      connectorRuntime.rss.setup = { setupType: "feed_config", readOnly: true, feeds: rssConfigStore.feeds, summaryProvider: rssConfigStore.summaryProvider, codexCliPath: rssConfigStore.codexCliPath };
      connectorRuntime.email.setup = createEmailSetup();
    }
    postgresHydrated = true;
  })();
  await postgresHydrationPromise;
}

function markPostgresDirty() {
  if (!durableState || !postgresHydrated) return;
  postgresDirty = true;
}

async function flushPostgresStateNow() {
  if (!durableState || !postgresHydrated) return;
  durableState.assertHealthy();
  if (!postgresDirty) return;
  postgresFlushPromise ??= (async () => {
    do {
      postgresDirty = false;
      await durableState!.save(currentPostgresSnapshot());
    } while (postgresDirty);
  })().finally(() => { postgresFlushPromise = undefined; });
  await postgresFlushPromise;
}

export function flushPostgresStateSoon() {
  // Compatibility for callers outside HTTP. No recursive retry on an outage.
  void flushPostgresStateNow().catch(() => console.error("[nerva] durable state unavailable; restart required"));
}

export async function flushPostgresStateForTest() {
  await ensurePostgresHydrated();
  markPostgresDirty();
  await flushPostgresStateNow();
}

export async function checkReadiness() {
  await ensurePostgresHydrated();
  if (durableState) await durableState.ping();
}

export async function closeStateForTest() { await durableState?.close(); }

function trackArrayMutations<T>(items: T[]) {
  const mutators = ["copyWithin", "fill", "pop", "push", "reverse", "shift", "sort", "splice", "unshift"] as const;
  for (const name of mutators) {
    const original = items[name] as unknown as (...args: unknown[]) => unknown;
    Object.defineProperty(items, name, {
      value: function trackedArrayMutation(this: T[], ...args: unknown[]) {
        // Store event time at insertion, never at render/reload time. Leave
        // legacy snapshots without timestamps unknown rather than inventing one.
        if (items === (auditLog as unknown) && (!POSTGRES_ENABLED || postgresHydrated) && ["push", "unshift", "splice"].includes(name)) {
          const inserted = name === "splice" ? args.slice(2) : args;
          for (const value of inserted) {
            if (value && typeof value === "object" && "when" in value && value.when === "now") value.when = new Date().toISOString();
          }
        }
        const result = original.apply(this, args);
        markPostgresDirty();
        return result;
      }
    });
  }
}

function trackSetMutations<T>(items: Set<T>) {
  const originalAdd = items.add;
  const originalDelete = items.delete;
  const originalClear = items.clear;
  items.add = function trackedSetAdd(value: T) {
    const result = originalAdd.call(this, value);
    markPostgresDirty();
    return result;
  };
  items.delete = function trackedSetDelete(value: T) {
    const result = originalDelete.call(this, value);
    markPostgresDirty();
    return result;
  };
  items.clear = function trackedSetClear() {
    const result = originalClear.call(this);
    markPostgresDirty();
    return result;
  };
}

trackArrayMutations(messages);
trackArrayMutations(tasks);
trackArrayMutations(actionLedger);
trackArrayMutations(auditLog);
trackArrayMutations(agentRuns);
trackArrayMutations(localAutomationRuns);
trackSetMutations(archived);

const connectorFixtures: Record<Connector, ConnectorFixture> = {
  wechat: {
    subject: "Warm intro request",
    summary: "WeChat message from a partner offering a warm intro to a customer contact.",
    action: "Confirm the WeChat reply before sending.",
    risk: "medium",
    group: "confirm",
    tags: ["Sales", "Intro"],
    needsDraft: true
  },
  lark: {
    subject: "Prod latency before customer checkpoint",
    summary: "Feishu thread says eval-worker latency is rising before a configured customer checkpoint.",
    action: "Decide rollback or cache fix, then notify the workspace thread.",
    risk: "high",
    group: "decide",
    tags: ["Prod", "Customer"],
    needsDecision: true
  },
  rss: {
    subject: "LLM-as-judge calibration",
    summary: "RSS item matched the eval reliability interest profile.",
    action: "Saved to read later.",
    risk: "low",
    group: "later",
    tags: ["Research"]
  },
  email: {
    subject: "Sensitive contract terms need review",
    summary: "Email includes revised commercial terms and valuation-sensitive details.",
    action: "Review terms and decide whether to negotiate before any reply.",
    risk: "high",
    group: "decide",
    tags: ["Sensitive", "Contract"],
    needsDecision: true
  }
};

function createWechatQrSetup(): Extract<ConnectorSetupState, { setupType: "wechat_qrcode" }> {
  return {
    setupType: "wechat_qrcode",
    qrStatus: "not_requested",
    operationPath: "/finder/v2/api/login/getLoginQrCode",
    realProviderRequired: true,
    providerExecution: "not_implemented"
  };
}

function createWechatComingSoonSetup(): Extract<ConnectorSetupState, { setupType: "coming_soon" }> {
  return {
    setupType: "coming_soon",
    availability: "coming_soon",
    disabled: true,
    reason: "Paused until managed local proxy and WTAPI session stability are de-risked"
  };
}

function createLarkCliSetup(): Extract<ConnectorSetupState, { setupType: "local_cli" }> {
  const cliPath = larkConfigStore.cliPath || "lark-cli";
  return {
    setupType: "local_cli",
    bridgeRequired: true,
    capabilityCheck: `${cliPath} --version`,
    cliPath,
    profile: larkConfigStore.profile,
    chatId: larkConfigStore.chatId,
    commands: {
      imSync: renderLarkCommand(larkIMSyncArgs({ pageSize: "20" })),
      messagesSearch: renderLarkCommand(larkMessagesSearchArgs({ pageSize: "20" })),
      chatMessagesList: renderLarkCommand(larkChatMessagesListArgs({ chatId: larkConfigStore.chatId || "<chat_id>", pageSize: "20" })),
      sendMessage: renderLarkCommand(larkIMSendArgs()),
      replyMessage: renderLarkCommand(larkIMReplyArgs()),
      calendarAgenda: renderLarkCommand(larkCalendarAgendaArgs()),
      calendarCreate: renderLarkCommand(larkArgs("calendar", "+create", "--format", "json")),
      calendarUpdate: renderLarkCommand(larkArgs("calendar", "+update", "--format", "json"))
    }
  };
}

function isExecutableOnPath(command: string) {
  const result = spawnSync(command, ["--version"], { stdio: "ignore", timeout: 2_000 });
  return !result.error && result.status === 0;
}

function localAutomationReadiness(provider: "lark" | "wechat"): ConnectorReadinessItem {
  const capability = localAutomationCapability();
  const blockedCheck = localAutomationBlockedCheck(capability.preflight);
  return {
    status: capability.mode === "ready" ? "ready" : "blocked",
    label: provider === "lark" ? "Local Feishu/Lark desktop fallback" : "Local WeChat desktop fallback",
    optional: true,
    command: capability.command,
    reason: capability.configured
      ? capability.mode === "ready"
        ? capability.worker.online
          ? "Local desktop automation is configured and the local bridge worker is polling."
          : "Local desktop automation is configured, but the local bridge worker is not currently polling."
        : blockedCheck
          ? `${blockedCheck.label || "Local desktop automation"}: ${blockedCheck.remediation || "Not ready."}`
          : capability.preflight?.error || "Local desktop automation command is configured, but preflight is blocked."
      : "Local desktop automation executor is not configured.",
    remediation: capability.configured
      ? capability.mode === "ready"
        ? capability.worker.online ? undefined : "Run `npm run bridge:local` on the local bridge host."
        : blockedCheck?.remediation || capability.preflight?.error || "Run `npm run bridge:local:preflight` on the local bridge host."
      : "Set `NERVA_LOCAL_RPA_COMMAND=\"node scripts/local-rpa-executor.mjs\"` on the local bridge host."
  };
}

function localAutomationCapability(): LocalAutomationCapability {
  const staleAfterMs = Number(process.env.NERVA_LOCAL_BRIDGE_STALE_AFTER_MS ?? 10_000);
  const lastSeenAtMs = localAutomationWorkerState.lastSeenAt ? Date.parse(localAutomationWorkerState.lastSeenAt) : 0;
  const workerOnline = Boolean(lastSeenAtMs && Date.now() - lastSeenAtMs <= staleAfterMs);
  const command = process.env.NERVA_LOCAL_RPA_COMMAND;
  const workerPreflight = workerOnline ? localAutomationWorkerState.preflight : undefined;
  const serverPreflight = !workerPreflight && command ? localAutomationPreflight(command) : undefined;
  const preflight = workerPreflight || serverPreflight;
  const configured = Boolean(workerOnline || command);
  const allowSend = Boolean(
    (workerPreflight && "allowSend" in workerPreflight ? workerPreflight.allowSend : undefined) ??
    (process.env.NERVA_LOCAL_RPA_ALLOW_SEND === "1")
  );
  const targetCheckReady = localAutomationTargetCheckReady(preflight);
  return {
    configured,
    command: workerOnline ? localAutomationWorkerState.executor || command : command,
    allowSend,
    mode: !configured ? "not_configured" : targetCheckReady ? "ready" : "disabled",
    preflight,
    worker: {
      online: workerOnline,
      executor: localAutomationWorkerState.executor,
      allowSend: workerPreflight && "allowSend" in workerPreflight ? Boolean(workerPreflight.allowSend) : undefined,
      lastSeenAt: localAutomationWorkerState.lastSeenAt,
      lastPollAt: localAutomationWorkerState.lastPollAt,
      lastRunId: localAutomationWorkerState.lastRunId,
      staleAfterMs
    },
    queue: localAutomationQueueSummary(),
    providers: {
      lark: true,
      wechat: true
    }
  };
}

function localAutomationQueueSummary() {
  cleanupStaleLocalAutomationRuns();
  return {
    queuedCount: localAutomationRuns.filter((item) => item.status === "queued_for_bridge" || item.status === "requires_local_bridge").length,
    runningCount: localAutomationRuns.filter((item) => item.status === "running").length,
    preparedCount: localAutomationRuns.filter((item) => item.status === "prepared").length,
    completedCount: localAutomationRuns.filter((item) => item.status === "completed").length,
    failedCount: localAutomationRuns.filter((item) => item.status === "failed").length
  };
}

function cleanupStaleLocalAutomationRuns() {
  const staleAfterMs = Number(process.env.NERVA_LOCAL_AUTOMATION_RUNNING_STALE_MS ?? 300_000);
  const now = Date.now();
  for (const run of localAutomationRuns) {
    if (run.status !== "running") continue;
    const startedAt = Date.parse(run.createdAt);
    if (!Number.isFinite(startedAt) || now - startedAt < staleAfterMs) continue;
    run.status = "failed";
    run.completedAt = new Date().toISOString();
    run.error = `Local automation run exceeded stale running threshold (${staleAfterMs}ms)`;
    auditLog.unshift({
      id: `audit-${run.id}-stale`,
      action: "local_automation_failed",
      risk: run.fallback.provider === "wechat" ? "medium" : "low",
      detail: `${run.fallback.label} marked failed after stale running timeout for ${run.fallback.target.displayName || run.fallback.provider}: ${run.error}`,
      approval: "auto",
      when: "now",
      referenceId: run.id
    });
  }
}

function localAutomationBlockedCheck(preflight: LocalAutomationPreflight | undefined) {
  return preflight?.checks?.find((check) => check.status !== "ready" && check.id !== "allow_send");
}

function localAutomationTargetCheckReady(preflight: LocalAutomationPreflight | undefined) {
  const checks = preflight?.checks ?? [];
  if (checks.length) return checks.every((check) => check.status === "ready" || check.id === "allow_send");
  return preflight?.status === "ready";
}

function localAutomationPreflight(command: string): LocalAutomationPreflight {
  const result = spawnSync(`${command} --preflight`, {
    shell: true,
    cwd: process.cwd(),
    encoding: "utf8",
    timeout: 8_000,
    env: process.env
  });
  const output = `${result.stdout || ""}${result.stderr || ""}`.trim();
  if (output) {
    try {
      return JSON.parse(output);
    } catch {
      return {
        status: "failed",
        error: `Local RPA preflight returned invalid JSON: ${output.slice(0, 240)}`
      };
    }
  }
  if (result.error) {
    return {
      status: "failed",
      error: result.error.message
    };
  }
  return {
    status: "failed",
    error: `Local RPA preflight exited ${result.status ?? "unknown"} without output`
  };
}

function actionRequiresApproval(action: ConnectorAction) {
  return action.provider === "wechat" || action.risk !== "low";
}

function providerOperationFor(action: ConnectorAction) {
  switch (action.provider) {
    case "wechat":
      return {
        connector: "wechat",
        baseUrl: "https://wx.chuapi.com",
        path: "/finder/v2/api/message/postText",
        operation: "post_text",
        headers: {
          "X-finder-TOKEN": "{{finder-token}}"
        },
        payload: {
          appId: "{{appId}}",
          toWxid: action.payload.conversationId,
          content: action.payload.text
        }
      };
    case "lark":
      const larkSetup = createLarkCliSetup();
      if (actionPayloadString(action, "operation") === "calendar_create") {
        return {
          connector: "lark",
          command: larkSetup.commands.calendarCreate,
          operation: "calendar_create",
          payload: {
            summary: actionPayloadString(action, "summary"),
            start: actionPayloadString(action, "start"),
            end: actionPayloadString(action, "end"),
            description: actionPayloadOptionalString(action, "description"),
            attendeeIds: actionPayloadOptionalString(action, "attendeeIds")
          }
        };
      }
      if (actionPayloadString(action, "operation") === "calendar_update") {
        return {
          connector: "lark",
          command: larkSetup.commands.calendarUpdate,
          operation: "calendar_update",
          payload: {
            eventId: actionPayloadString(action, "eventId"),
            summary: actionPayloadOptionalString(action, "summary"),
            start: actionPayloadOptionalString(action, "start"),
            end: actionPayloadOptionalString(action, "end"),
            description: actionPayloadOptionalString(action, "description"),
            addAttendeeIds: actionPayloadOptionalString(action, "addAttendeeIds"),
            removeAttendeeIds: actionPayloadOptionalString(action, "removeAttendeeIds")
          }
        };
      }
      const messageId = actionPayloadOptionalString(action, "messageId");
      return {
        connector: "lark",
        command: messageId ? larkSetup.commands.replyMessage : larkSetup.commands.sendMessage,
        operation: messageId ? "reply_message" : "send_message",
        payload: {
          chatId: larkActionChatId(action),
          messageId,
          text: actionPayloadString(action, "text")
        }
      };
    case "email":
      return {
        connector: "email",
        operation: "smtp_send",
        host: emailConfigStore.smtpHost,
        port: emailConfigStore.smtpPort,
        payload: {
          to: action.payload.to,
          from: emailConfigStore.smtpFrom ?? emailConfigStore.account,
          subject: action.payload.subject,
          text: action.payload.text
        }
      };
    case "rss":
      return {
        connector: "rss",
        operation: "read_only_blocked",
        payload: {}
      };
  }
}

function resetWechatApprovalFixture() {
  const action = connectorActions["action-wechat-pending"];
  if (action) {
    action.status = "waiting_approval";
    action.providerResultId = undefined;
  }
  const approval = approvals.find((item) => item.id === "approval-wechat-reply");
  if (approval) {
    approval.status = "pending";
    approval.decidedBy = undefined;
    approval.decidedAt = undefined;
  }
}

function resetLarkApprovalFixtures() {
  const clearActionExecutions = (id: string) => {
    for (const [key, execution] of externalActionExecutions.entries()) {
      if (execution.actionId === id) externalActionExecutions.delete(key);
    }
  };
  const resetExecutedFixture = (id: string) => {
    const action = connectorActions[id];
    if (!action) return;
    clearActionExecutions(id);
    externalActionExecutions.delete(externalActionIdempotencyKey(action));
    action.status = "ready";
    action.providerResultId = undefined;
  };
  resetExecutedFixture("action-lark-low-risk");
  resetExecutedFixture("action-lark-target-chat");
  resetExecutedFixture("action-lark-calendar-approved");

  const createAction = connectorActions["action-lark-calendar-pending"];
  if (createAction) {
    clearActionExecutions(createAction.id);
    externalActionExecutions.delete(externalActionIdempotencyKey(createAction));
    createAction.status = "waiting_approval";
    createAction.providerResultId = undefined;
  }
  const updateAction = connectorActions["action-lark-calendar-update-pending"];
  if (updateAction) {
    clearActionExecutions(updateAction.id);
    externalActionExecutions.delete(externalActionIdempotencyKey(updateAction));
    updateAction.status = "waiting_approval";
    updateAction.providerResultId = undefined;
    updateAction.payload = {
      operation: "calendar_update",
      eventId: "calendar_evt_pending",
      summary: "Customer renewal review updated",
      start: "2026-06-12T10:15:00+08:00",
      end: "2026-06-12T10:45:00+08:00",
      description: "Updated renewal next steps."
    };
    externalActionExecutions.delete(externalActionIdempotencyKey(updateAction));
  }
  for (let index = approvals.length - 1; index >= 0; index -= 1) {
    if (approvals[index].actionId === "action-lark-calendar-pending" || approvals[index].actionId === "action-lark-calendar-update-pending") {
      approvals.splice(index, 1);
    }
  }
}

function wechatConfigSummary() {
  return {
    hasFinderToken: Boolean(wechatConfigStore.finderToken),
    tokenMasked: wechatConfigStore.finderToken ? maskSecret(wechatConfigStore.finderToken) : undefined,
    regionId: wechatConfigStore.regionId,
    deviceType: wechatConfigStore.deviceType,
    proxyIp: wechatConfigStore.proxyIp ? "provided" : "not_provided"
  };
}

function emailConfigSummary() {
  return {
    mode: emailConfigStore.mode ?? "forwarding",
    account: emailConfigStore.account,
    sourceAddress: emailConfigStore.sourceAddress,
    forwardingAlias: emailConfigStore.forwardingAlias,
    verificationStatus: emailConfigStore.verificationStatus ?? "not_started",
    lastInboundAt: emailConfigStore.lastInboundAt,
    larkMailCliPath: emailConfigStore.larkCliPath,
    larkMailMailbox: emailConfigStore.larkMailMailbox,
    imapConfigured: Boolean(emailConfigStore.imapHost && emailConfigStore.imapPort),
    smtpConfigured: Boolean(emailConfigStore.smtpHost && emailConfigStore.smtpPort),
    imapCredentialsStored: Boolean(emailConfigStore.imapUser && emailConfigStore.imapPassword),
    smtpCredentialsStored: Boolean(emailConfigStore.smtpUser && emailConfigStore.smtpPassword),
    smtpFrom: emailConfigStore.smtpFrom,
    smtpStartTls: Boolean(emailConfigStore.smtpStartTls),
    fixtureConfigured: Boolean(emailConfigStore.fixtureUrl)
  };
}

function rssConfigSummary() {
  const latestRSSItem = messages.find((message) => message.source === "rss" && !isDemoRSSMessage(message));
  return {
    feedCount: rssConfigStore.feeds.length,
    feeds: rssConfigStore.feeds,
    summaryProvider: rssConfigStore.summaryProvider,
    codexCliPath: rssConfigStore.codexCliPath,
    lastItem: rssConfigStore.lastItem ?? (latestRSSItem ? {
      title: latestRSSItem.subject,
      url: rssConfigStore.feeds[0]?.url ?? DEFAULT_RSS_FEED_URL,
      providerId: latestRSSItem.id,
      receivedAt: connectorRuntime.rss.lastSyncedAt
    } : undefined)
  };
}

function larkConfigSummary() {
  return {
    cliPath: larkConfigStore.cliPath || "lark-cli",
    profile: larkConfigStore.profile,
    chatId: larkConfigStore.chatId,
    bridgeRequired: true,
    commands: createLarkCliSetup().commands
  };
}

function createEmailSetup(): ConnectorSetupState {
  if ((emailConfigStore.mode ?? "forwarding") === "forwarding") {
    return {
      setupType: "email_forwarding",
      mode: "forwarding",
      sourceAddress: emailConfigStore.sourceAddress ?? emailConfigStore.account,
      forwardingAlias: emailConfigStore.forwardingAlias,
      verificationStatus: emailConfigStore.verificationStatus ?? "not_started",
      lastInboundAt: emailConfigStore.lastInboundAt
    };
  }
  if (emailConfigStore.mode === "lark_mail") {
    const cliPath = emailConfigStore.larkCliPath ?? larkConfigStore.cliPath;
    return {
      setupType: "local_cli_mail",
      mode: "lark_mail",
      bridgeRequired: true,
      capabilityCheck: `${cliPath} mail --help`,
      cliPath,
      mailbox: emailConfigStore.larkMailMailbox
    };
  }
  return {
    setupType: "email_config",
    mode: "imap_smtp",
    supportsProvider: "gmail",
    account: emailConfigStore.account,
    imapHost: emailConfigStore.imapHost,
    imapPort: emailConfigStore.imapPort,
    imapSecure: emailConfigStore.imapSecure,
    smtpHost: emailConfigStore.smtpHost,
    smtpPort: emailConfigStore.smtpPort,
    smtpFrom: emailConfigStore.smtpFrom,
    smtpSecure: emailConfigStore.smtpSecure,
    smtpStartTls: emailConfigStore.smtpStartTls,
    fixtureUrl: emailConfigStore.fixtureUrl
  };
}

function maskSecret(value: string) {
  if (value.length <= 8) return "********";
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

function isActiveInboxItem(message: Message) {
  if (archived.has(message.id)) return false;
  if (message.snoozedUntil && Date.parse(message.snoozedUntil) > Date.now()) return false;
  return !["handled", "archived", "muted"].includes(message.status ?? "");
}

export function listInbox() {
  return messages.filter(isActiveInboxItem);
}

export function getInboxItem(id: string) {
  // Archived items remain accessible as task/source evidence to the owner.
  return messages.find((message) => message.id === id);
}

export function getInboxEvidence(id: string) {
  const actionIds = new Set(Object.values(connectorActions).filter(action => action.payload.inboxItemId === id).map(action => action.id));
  return {
    approvals: approvals.filter(approval => approval.actionId && actionIds.has(approval.actionId)),
    agentRuns: agentRuns.filter(run => run.context.inboxItemId === id || run.context.messageId === id)
  };
}

export async function getInboxItemWithEnrichment(id: string) {
  const item = getInboxItem(id);
  if (!item) return undefined;
  await enrichLarkInboxItemSender(item);
  return item;
}

async function enrichLarkInboxItemSender(item: Message) {
  if (item.source !== "lark" || !item.connectorContext) return;
  const context = item.connectorContext as Record<string, string>;
  const recentMessages = parseLarkRecentMessageContext(context.recentMessages);
  const lookupIds = [
    context.senderId,
    ...recentMessages.map((message) => message.senderId)
  ].filter((value): value is string => Boolean(value));
  if (lookupIds.length) {
    await hydrateLarkSenderIds(lookupIds);
  }
  if (!context.sender && context.senderId) {
    const sender = larkSenderNameById.get(context.senderId);
    if (sender) context.sender = sender;
  }
  let changedRecent = false;
  for (const message of recentMessages) {
    if (message.sender || !message.senderId) continue;
    const sender = larkSenderNameById.get(message.senderId);
    if (!sender) continue;
    message.sender = sender;
    changedRecent = true;
  }
  if (changedRecent) {
    context.recentMessages = JSON.stringify(recentMessages);
  }
}

function parseLarkRecentMessageContext(value?: string): LarkRecentMessage[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function archiveInboxItem(id: string) {
  const item = messages.find((message) => message.id === id);
  if (!item) return false;
  archived.add(id);
  item.status = "archived";
  item.handledAt = new Date().toISOString();
  item.handledBy = "user";
  appendActionLedgerEntry({
    decisionItemId: item.id,
    action: "archived",
    actor: "user",
    risk: "low",
    detail: `Archived ${item.subject}`
  });
  return true;
}

export function ignoreInboxItem(id: string) {
  const item = messages.find((message) => message.id === id);
  if (!item) return false;
  archived.add(id);
  item.status = "handled";
  item.handledAt = new Date().toISOString();
  item.handledBy = "user";
  appendActionLedgerEntry({
    decisionItemId: item.id,
    action: "ignored",
    actor: "user",
    risk: "low",
    detail: `Marked ${item.subject} as read / ignored`
  });
  return true;
}

type HandleInboxItemInput = {
  action?: ActionLedgerAction;
  provider?: string;
  providerResultId?: string;
  actionId?: string;
  externalActionId?: string;
  runtimeRunId?: string;
  via?: string;
};

function appendActionLedgerEntry(input: {
  decisionItemId: string;
  action: ActionLedgerAction;
  actor: ActionLedgerEntry["actor"];
  detail: string;
  risk: Risk;
  runtimeRunId?: string;
  externalActionId?: string;
  providerResultId?: string;
}) {
  const createdAt = new Date().toISOString();
  const entry: ActionLedgerEntry = {
    id: `ledger-${input.decisionItemId}-${input.action}-${Date.now()}-${actionLedger.length}`,
    ownerId: "owner",
    decisionItemId: input.decisionItemId,
    action: input.action,
    actor: input.actor,
    detail: input.detail,
    runtimeRunId: input.runtimeRunId,
    externalActionId: input.externalActionId,
    providerResultId: input.providerResultId,
    createdAt
  };
  actionLedger.unshift(entry);
  auditLog.unshift({
    id: `audit-${entry.id}`,
    action: input.action,
    risk: input.risk,
    detail: input.detail,
    approval: input.actor === "agent" || input.actor === "runtime" ? "auto" : "none",
    when: "now",
    ref: input.decisionItemId,
    referenceId: input.decisionItemId,
    decisionItemId: input.decisionItemId,
    runtimeRunId: input.runtimeRunId,
    externalActionId: input.externalActionId,
    providerResultId: input.providerResultId
  });
  return entry;
}

export function handleInboxItemAfterExternalAction(id: string, input: HandleInboxItemInput = {}) {
  const item = messages.find((message) => message.id === id);
  if (!item) return false;
  if (archived.has(id)) return true;
  archived.add(id);
  item.status = "handled";
  item.handledAt = new Date().toISOString();
  item.handledBy = input.via === "local_automation" ? "runtime" : "connector";
  if (input.runtimeRunId) item.runtimeRunId = input.runtimeRunId;
  const provider = input.provider || item.source;
  const via = input.via ? ` via ${input.via}` : "";
  const result = input.providerResultId ? ` (${input.providerResultId})` : "";
  appendActionLedgerEntry({
    decisionItemId: item.id,
    action: input.action ?? "sent",
    actor: input.via === "local_automation" ? "runtime" : "connector",
    risk: item.risk,
    detail: `Marked ${item.subject} handled after ${provider} send${via}${result}`,
    runtimeRunId: input.runtimeRunId,
    externalActionId: input.externalActionId ?? input.actionId,
    providerResultId: input.providerResultId
  });
  return true;
}

export function listTasks() {
  return tasks;
}

export function createTaskFromInbox(inboxItemId: string) {
  const existing = tasks.find((task) => task.sourceInboxItemId === inboxItemId);
  if (existing) return existing;
  const item = messages.find((message) => message.id === inboxItemId);
  if (!item) return undefined;
  const task: Task = { id: crypto.randomUUID(), title: item.subject, status: "todo",
    priority: item.risk, source: item.source, next: item.action, due: "No due date",
    sourceInboxItemId: item.id };
  tasks.unshift(task);
  archived.add(item.id);
  item.status = "handled";
  item.handledBy = "user";
  item.handledAt = new Date().toISOString();
  appendActionLedgerEntry({ decisionItemId: item.id, action: "converted_to_task", actor: "user",
    risk: item.risk, detail: `Created task ${task.id} from ${item.subject}` });
  return task;
}

export function snoozeInboxItem(id: string, until: string) {
  const time = Date.parse(until);
  if (!Number.isFinite(time) || time <= Date.now() || time > Date.now() + 366 * 86_400_000) return { error: "Snooze time must be within the next year", httpStatus: 400 };
  const item = messages.find((message) => message.id === id && isActiveInboxItem(message));
  if (!item) return undefined;
  item.snoozedUntil = new Date(time).toISOString();
  auditLog.unshift({ id: crypto.randomUUID(), action: "snoozed", risk: "low", approval: "none", when: "now", ref: id,
    detail: `Snoozed ${item.subject} until ${item.snoozedUntil}; inbox reminder only` });
  return { ok: true, until: item.snoozedUntil };
}

export function restoreInboxItem(id: string) {
  const item = messages.find((message) => message.id === id);
  if (!item) return false;
  archived.delete(id);
  item.status = item.group === "confirm" ? "waiting_confirmation" : "needs_decision";
  delete item.snoozedUntil;
  delete item.handledAt;
  delete item.handledBy;
  auditLog.unshift({ id: crypto.randomUUID(), action: "restored", risk: "low", approval: "none", when: "now", ref: id,
    detail: `Restored ${item.subject} to inbox; no external action was undone` });
  return true;
}

export function updateTask(id: string, patch: Partial<Pick<Task, "status">>) {
  const task = tasks.find((item) => item.id === id);
  if (!task) return undefined;
  if (patch.status) task.status = patch.status;
  auditLog.unshift({
    id: `audit-${id}-task`,
    action: "task_update",
    risk: task.priority,
    detail: `Task ${id} set to ${task.status}`,
    approval: "none",
    when: "now"
  });
  return task;
}

export function listConnectors() {
  return connectors.map((connector) => connectorAccountWithRuntimeStatus(connector));
}

function connectorAccountWithRuntimeStatus(account: ConnectorAccount): ConnectorAccount {
  if (account.id !== "email") return account;
  const mode = emailConfigStore.mode ?? "forwarding";
  const connected = mode === "lark_mail" ||
    mode === "imap_smtp" ||
    (mode === "forwarding" && emailConfigStore.verificationStatus === "verified");
  return connected ? { ...account, status: "connected" } : account;
}

export type ConnectorConnectConfig = {
  finderToken?: string;
  regionId?: string;
  deviceType?: string;
  proxyIp?: string;
  providerBaseUrl?: string;
  requestRealQr?: boolean;
  cliPath?: string;
  profile?: string;
  chatId?: string;
  feeds?: Array<{ url: string; title?: string }>;
  codexCliPath?: string;
  summaryProvider?: "codex_cli" | "local";
  mode?: "forwarding" | "imap_smtp" | "lark_mail";
  account?: string;
  mailbox?: string;
  sourceAddress?: string;
  forwardingAlias?: string;
  imapHost?: string;
  imapPort?: number;
  imapUser?: string;
  imapPassword?: string;
  imapSecure?: boolean;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPassword?: string;
  smtpFrom?: string;
  smtpSecure?: boolean;
  smtpStartTls?: boolean;
  fixtureUrl?: string;
};

export async function connectProvider(provider: Connector, input?: ConnectorConnectConfig) {
  const baseAccount = connectors.find((connector) => connector.id === provider);
  const account = baseAccount ? connectorAccountWithRuntimeStatus(baseAccount) : undefined;
  if (!account) return undefined;
  switch (provider) {
    case "wechat": {
      const setup = createWechatComingSoonSetup();
      connectorRuntime.wechat.setup = setup;
      connectorRuntime.wechat.lastError = undefined;
      return {
        setupType: "coming_soon",
        provider,
        account,
        availability: setup.availability,
        disabled: setup.disabled,
        reason: setup.reason,
        nextAction: "wait_for_managed_wechat_proxy"
      };
    }
    case "lark": {
      if (input?.cliPath?.trim()) larkConfigStore.cliPath = input.cliPath.trim();
      if (input?.profile !== undefined) larkConfigStore.profile = input.profile || undefined;
      if (input?.chatId !== undefined) larkConfigStore.chatId = input.chatId || undefined;
      resetLarkApprovalFixtures();
      larkAuthSessions.splice(0, larkAuthSessions.length);
      const setup = createLarkCliSetup();
      connectorRuntime.lark.setup = setup;
      return {
        setupType: "local_cli",
        provider,
        account,
        command: setup.cliPath,
        capabilityCheck: setup.capabilityCheck,
        nextAction: "verify_lark_cli_profile",
        bridgeRequired: setup.bridgeRequired,
        capabilities: ["im.read", "im.send", "calendar.read", "calendar.write"],
        commands: setup.commands
      };
    }
    case "rss":
      if (Array.isArray(input?.feeds)) {
        if (input.feeds.length > 20) return { error: "At most 20 feeds are supported", httpStatus: 400 };
        try { for (const feed of input.feeds) validatePublicURL(feed.url); }
        catch { return { error: "RSS feeds must use public HTTP(S) URLs without credentials", httpStatus: 400 }; }
        rssConfigStore.feeds = input.feeds.filter((feed) => typeof feed.url === "string" && feed.url.trim()).map((feed) => ({
          url: feed.url.trim(),
          title: feed.title?.trim() || undefined
        }));
        rssConfigStore.seenIds.clear();
        rssConfigStore.lastItem = undefined;
        pruneDemoRSSMessages();
      }
      if (typeof input?.codexCliPath === "string" && input.codexCliPath.trim()) {
        rssConfigStore.codexCliPath = input.codexCliPath.trim();
        rssConfigStore.summaryProvider = "codex_cli";
      }
      if (input?.summaryProvider === "local") {
        rssConfigStore.summaryProvider = "local";
      }
      connectorRuntime.rss.setup = { setupType: "feed_config", readOnly: true, feeds: rssConfigStore.feeds, summaryProvider: rssConfigStore.summaryProvider, codexCliPath: rssConfigStore.codexCliPath };
      return {
        setupType: "feed_config",
        provider,
        account,
        readOnly: true,
        feedCount: rssConfigStore.feeds.length,
        configSummary: rssConfigSummary(),
        nextAction: "add_or_import_feed_urls"
      };
    case "email":
      if (input?.mode === "lark_mail") {
        emailConfigStore.mode = "lark_mail";
        emailConfigStore.larkCliPath = input.cliPath?.trim() || larkConfigStore.cliPath;
        if (input.mailbox !== undefined) emailConfigStore.larkMailMailbox = input.mailbox.trim() || undefined;
        if (input.account !== undefined) emailConfigStore.account = input.account || undefined;
        connectorRuntime.email.setup = createEmailSetup();
        return {
          setupType: "local_cli_mail",
          provider,
          account: connectorAccountWithRuntimeStatus(account),
          mode: "lark_mail",
          command: emailConfigStore.larkCliPath,
          mailbox: emailConfigStore.larkMailMailbox,
          capabilityCheck: `${emailConfigStore.larkCliPath} mail --help`,
          bridgeRequired: true,
          nextAction: "verify_lark_cli_mail_capability",
          capabilities: ["lark.mail.read"]
        };
      }
      if (input?.mode === "forwarding" || input?.sourceAddress || input?.forwardingAlias) {
        const setup = createEmailForwardingAddress({
          sourceAddress: input.sourceAddress ?? input.account ?? emailConfigStore.sourceAddress ?? emailConfigStore.account
        });
        return {
          setupType: "email_forwarding",
          provider,
          account: connectorAccountWithRuntimeStatus(account),
          mode: "forwarding",
          forwardingAlias: setup.forwardingAlias,
          sourceAddress: setup.sourceAddress,
          verificationStatus: setup.verificationStatus,
          configSummary: emailConfigSummary(),
          nextAction: "configure_forwarding_rule",
          capabilities: ["email.forwarding.read", "email.inbound.webhook"]
        };
      }
      if (PRODUCTION) return { error: "IMAP ingestion is not production-ready; use email forwarding", httpStatus: 409 };
      emailConfigStore.mode = "imap_smtp";
      applyEmailEnvConfig(input);
      if (input?.account !== undefined) emailConfigStore.account = input.account || undefined;
      if (input?.imapHost !== undefined) emailConfigStore.imapHost = input.imapHost || undefined;
      if (input?.imapPort !== undefined) emailConfigStore.imapPort = Number(input.imapPort) || undefined;
      if (input?.imapUser !== undefined) emailConfigStore.imapUser = input.imapUser || undefined;
      if (input?.imapPassword !== undefined) emailConfigStore.imapPassword = input.imapPassword || undefined;
      if (input?.imapSecure !== undefined) emailConfigStore.imapSecure = Boolean(input.imapSecure);
      if (input?.smtpHost !== undefined) emailConfigStore.smtpHost = input.smtpHost || undefined;
      if (input?.smtpPort !== undefined) emailConfigStore.smtpPort = Number(input.smtpPort) || undefined;
      if (input?.smtpUser !== undefined) emailConfigStore.smtpUser = input.smtpUser || undefined;
      if (input?.smtpPassword !== undefined) emailConfigStore.smtpPassword = input.smtpPassword || undefined;
      if (input?.smtpFrom !== undefined) emailConfigStore.smtpFrom = input.smtpFrom || undefined;
      if (input?.smtpSecure !== undefined) emailConfigStore.smtpSecure = Boolean(input.smtpSecure);
      if (input?.smtpStartTls !== undefined) emailConfigStore.smtpStartTls = Boolean(input.smtpStartTls);
      if (input?.fixtureUrl !== undefined) emailConfigStore.fixtureUrl = input.fixtureUrl || undefined;
      connectorRuntime.email.setup = createEmailSetup();
      return {
        setupType: "email_config",
        provider,
        account: connectorAccountWithRuntimeStatus(account),
        mode: "imap_smtp",
        supportsProvider: "gmail",
        configSummary: emailConfigSummary(),
        nextAction: "configure_advanced_imap_smtp",
        capabilities: ["imap.read", "smtp.send", "gmail.compatible"]
      };
  }
}

export function createEmailForwardingAddress(input: { sourceAddress?: string }) {
  const sourceAddress = normalizeEmailAddress(input.sourceAddress);
  if (!sourceAddress) throw new Error("sourceAddress is required");
  const previousSourceAddress = emailConfigStore.sourceAddress;
  emailConfigStore.mode = "forwarding";
  emailConfigStore.sourceAddress = sourceAddress;
  emailConfigStore.account = sourceAddress;
  const account = connectors.find((connector) => connector.id === "email");
  if (account) account.status = "pending";
  const forwardingDomain = getEmailForwardingDomain();
  if (
    previousSourceAddress !== sourceAddress ||
    !emailConfigStore.forwardingAlias ||
    !emailConfigStore.forwardingAlias.endsWith(`@${forwardingDomain}`)
  ) {
    emailConfigStore.forwardingAlias = generateForwardingAlias(sourceAddress);
  }
  emailConfigStore.verificationStatus = "waiting_forward";
  connectorRuntime.email.setup = createEmailSetup();
  const auditEntry: Activity = {
    id: `audit-email-alias-created-${Date.now()}`,
    action: "email_forwarding_alias_created",
    risk: "low",
    detail: `Created forwarding alias ${emailConfigStore.forwardingAlias} for ${sourceAddress}`,
    approval: "none",
    when: "now"
  };
  auditLog.unshift(auditEntry);
  return {
    setupType: "email_forwarding",
    mode: "forwarding",
    sourceAddress,
    forwardingAlias: emailConfigStore.forwardingAlias,
    verificationStatus: emailConfigStore.verificationStatus,
    auditLog: auditEntry
  };
}

export type EmailInboundPayload = {
  providerMessageId?: string;
  messageId?: string;
  to?: string;
  recipient?: string;
  from?: string;
  subject?: string;
  text?: string;
  html?: string;
  rawMime?: string;
  receivedAt?: string;
};

export type CloudflareEmailInboundPayload = {
  provider?: "cloudflare_email_routing";
  envelope?: {
    from?: string;
    to?: string;
  };
  headers?: Record<string, string>;
  rawMime?: string;
  rawSize?: number;
  receivedAt?: string;
};

export function handleCloudflareEmailInbound(input: CloudflareEmailInboundPayload, signature?: string | null) {
  const headers = normalizeHeaderRecord(input.headers);
  return handleInboundEmail(
    {
      providerMessageId: headers["message-id"],
      messageId: headers["message-id"],
      to: input.envelope?.to ?? headers.to,
      from: input.envelope?.from ?? headers.from,
      subject: headers.subject,
      text: undefined,
      rawMime: input.rawMime,
      receivedAt: input.receivedAt
    },
    signature
  );
}

export function handleInboundEmail(input: EmailInboundPayload, signature?: string | null) {
  if (!verifyInboundEmailSignature(signature)) {
    return {
      ok: false,
      error: "Invalid or missing inbound email signature",
      httpStatus: 401
    };
  }
  const parsed = normalizeInboundEmail(input);
  const alias = emailConfigStore.forwardingAlias?.toLowerCase();
  if (!alias || parsed.recipient.toLowerCase() !== alias) {
    return {
      ok: false,
      error: "Inbound email recipient does not match a configured forwarding alias",
      httpStatus: 404
    };
  }

  const now = new Date().toISOString();
  if (emailInboundSeenIds.has(parsed.providerId)) {
    const duplicateAudit: Activity = {
      id: `audit-email-duplicate-${Date.now()}`,
      action: "connector_sync_duplicate",
      risk: "low",
      detail: `Ignored duplicate forwarded email ${parsed.providerId}`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(duplicateAudit);
    return {
      ok: true,
      duplicate: true,
      providerId: parsed.providerId,
      auditLog: duplicateAudit
    };
  }
  emailInboundSeenIds.add(parsed.providerId);
  emailConfigStore.mode = "forwarding";
  emailConfigStore.lastInboundAt = parsed.receivedAt ?? now;

  if (looksLikeForwardingVerification(parsed)) {
    emailConfigStore.verificationStatus = "verified";
    const account = connectors.find((connector) => connector.id === "email");
    if (account) account.status = "connected";
    connectorRuntime.email.setup = createEmailSetup();
    const auditEntry: Activity = {
      id: `audit-email-forwarding-verified-${Date.now()}`,
      action: "email_forwarding_verification_received",
      risk: "low",
      detail: `Received forwarding verification mail for ${emailConfigStore.forwardingAlias}`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    // Keep the confirmation message visible: the user may need its link/code.
  }

  if (emailConfigStore.verificationStatus !== "verified") {
    emailConfigStore.verificationStatus = "verified";
  }
  const account = connectors.find((connector) => connector.id === "email");
  if (account) account.status = "connected";
  const runNumber = emailInboundSeenIds.size;
  const inboxItem: Message = {
    id: `inbound-email-${runNumber}`,
    group: "confirm",
    source: "email",
    from: null,
    subject: parsed.subject,
    summary: parsed.text || stripHTML(parsed.html) || `Forwarded email from ${parsed.from || emailConfigStore.sourceAddress || "configured mailbox"}`,
    action: "Review forwarded email and decide whether it needs a reply.",
    risk: "medium",
    when: parsed.receivedAt ?? now,
    tags: ["Email", "Forwarded"],
    originalText: parsed.text || stripHTML(parsed.html),
    connectorContext: { providerId: parsed.providerId, sender: parsed.from, receivedAt: parsed.receivedAt ?? now, sourceMode: "forwarding" },
    needsDraft: false,
    needsDecision: true
  };
  const sourceItem = {
    id: `source-email-inbound-${runNumber}`,
    connectorAccountId: "email",
    provider: "email",
    providerId: parsed.providerId,
    sourceKind: "message",
    receivedAt: parsed.receivedAt ?? now
  };
  const auditEntry: Activity = {
    id: `audit-email-inbound-${runNumber}-${Date.now()}`,
    action: "email_inbound_received",
    risk: "low",
    detail: `Received forwarded email ${parsed.subject}`,
    approval: "none",
    when: "now"
  };
  messages.unshift(inboxItem);
  auditLog.unshift(auditEntry);
  connectorRuntime.email.cursor = `email_forward_${runNumber}`;
  connectorRuntime.email.lastSyncStatus = "succeeded";
  connectorRuntime.email.lastError = undefined;
  connectorRuntime.email.lastSyncedAt = now;
  connectorRuntime.email.setup = createEmailSetup();
  return {
    ok: true,
    sourceItem,
    normalizedInboxItem: inboxItem,
    auditLog: auditEntry,
    sourceItemId: sourceItem.id,
    inboxItemId: inboxItem.id,
    verificationStatus: emailConfigStore.verificationStatus
  };
}

function normalizeEmailAddress(value?: string) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return undefined;
  return text;
}

function generateForwardingAlias(sourceAddress: string) {
  const domain = getEmailForwardingDomain();
  const base = sourceAddress
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "mailbox";
  for (let attempts = 0; attempts < 20; attempts += 1) {
    const token = randomBytes(3).toString("hex");
    const alias = `${base}.${token}@${domain}`;
    if (!emailForwardingAliases.has(alias)) {
      emailForwardingAliases.add(alias);
      return alias;
    }
  }
  throw new Error("Unable to generate a unique forwarding alias");
}

function getEmailForwardingDomain() {
  const configured = process.env.NERVA_EMAIL_FORWARDING_DOMAIN?.trim();
  if (PRODUCTION && (!configured || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(configured))) throw new Error("Configure a verified email forwarding domain first");
  return configured || "inbox.example.test";
}

function normalizeInboundEmail(input: EmailInboundPayload) {
  const rawHeaders = input.rawMime ? parseRawEmailHeaders(input.rawMime) : {};
  const recipient = input.to ?? input.recipient ?? rawHeaders.to ?? "";
  const subject = input.subject ?? rawHeaders.subject ?? "Forwarded email";
  const text = input.text ?? rawMimeBody(input.rawMime);
  return {
    providerId:
      input.messageId ??
      input.providerMessageId ??
      rawHeaders["message-id"] ??
      createHash("sha256").update(JSON.stringify([recipient, input.from ?? rawHeaders.from, subject, text, input.html])).digest("hex"),
    recipient,
    from: input.from ?? rawHeaders.from ?? "",
    subject,
    text: text ?? "",
    html: input.html ?? "",
    receivedAt: input.receivedAt
  };
}

function normalizeHeaderRecord(headers?: Record<string, string>) {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    normalized[key.toLowerCase()] = value;
  }
  return normalized;
}

function parseRawEmailHeaders(rawMime: string) {
  const [headerBlock] = rawMime.split(/\r?\n\r?\n/);
  const headers: Record<string, string> = {};
  let current = "";
  for (const line of headerBlock.split(/\r?\n/)) {
    if (/^\s/.test(line) && current) {
      headers[current] = `${headers[current]} ${line.trim()}`;
      continue;
    }
    const index = line.indexOf(":");
    if (index <= 0) continue;
    current = line.slice(0, index).trim().toLowerCase();
    headers[current] = line.slice(index + 1).trim();
  }
  return headers;
}

function rawMimeBody(rawMime?: string) {
  if (!rawMime) return undefined;
  return rawMime.split(/\r?\n\r?\n/).slice(1).join("\n\n").trim();
}

function looksLikeForwardingVerification(email: ReturnType<typeof normalizeInboundEmail>) {
  return /(?:forwarding-noreply|gmail-noreply)@google\.com/i.test(email.from) && /forwarding confirmation/i.test(email.subject);
}

function applyEmailEnvConfig(input?: ConnectorConnectConfig) {
  const env = readLocalRealEnv();
  const value = (key: string) => process.env[key] ?? env[key];
  const shouldUseEnv = (key: keyof ConnectorConnectConfig) => input?.[key] === undefined || input?.[key] === "";
  if (shouldUseEnv("account")) emailConfigStore.account = value("NERVA_EMAIL_ACCOUNT") || emailConfigStore.account;
  if (shouldUseEnv("imapHost")) emailConfigStore.imapHost = value("NERVA_EMAIL_IMAP_HOST") || emailConfigStore.imapHost;
  if (shouldUseEnv("imapPort")) emailConfigStore.imapPort = Number(value("NERVA_EMAIL_IMAP_PORT") || emailConfigStore.imapPort || 993);
  if (shouldUseEnv("imapUser")) emailConfigStore.imapUser = value("NERVA_EMAIL_IMAP_USER") || value("NERVA_EMAIL_ACCOUNT") || emailConfigStore.imapUser;
  if (shouldUseEnv("imapPassword")) emailConfigStore.imapPassword = value("NERVA_EMAIL_IMAP_PASSWORD") || emailConfigStore.imapPassword;
  if (shouldUseEnv("imapSecure")) emailConfigStore.imapSecure = value("NERVA_EMAIL_IMAP_SECURE") !== "false";
  if (shouldUseEnv("smtpHost")) emailConfigStore.smtpHost = value("NERVA_EMAIL_SMTP_HOST") || emailConfigStore.smtpHost;
  if (shouldUseEnv("smtpPort")) emailConfigStore.smtpPort = Number(value("NERVA_EMAIL_SMTP_PORT") || emailConfigStore.smtpPort || 587);
  if (shouldUseEnv("smtpUser")) emailConfigStore.smtpUser = value("NERVA_EMAIL_SMTP_USER") || value("NERVA_EMAIL_ACCOUNT") || emailConfigStore.smtpUser;
  if (shouldUseEnv("smtpPassword")) emailConfigStore.smtpPassword = value("NERVA_EMAIL_SMTP_PASSWORD") || emailConfigStore.smtpPassword;
  if (shouldUseEnv("smtpFrom")) emailConfigStore.smtpFrom = value("NERVA_EMAIL_SMTP_FROM") || value("NERVA_EMAIL_ACCOUNT") || emailConfigStore.smtpFrom;
  if (shouldUseEnv("smtpSecure")) emailConfigStore.smtpSecure = value("NERVA_EMAIL_SMTP_SECURE") === "true";
  if (shouldUseEnv("smtpStartTls")) {
    const smtpSecure = value("NERVA_EMAIL_SMTP_SECURE") === "true";
    emailConfigStore.smtpStartTls = value("NERVA_EMAIL_SMTP_STARTTLS") !== "false" && !smtpSecure;
  }
  if (shouldUseEnv("fixtureUrl")) emailConfigStore.fixtureUrl = value("NERVA_EMAIL_FIXTURE_URL") || emailConfigStore.fixtureUrl;
}

function readLocalRealEnv() {
  try {
    const result = spawnSync("cat", [".env.real"], { encoding: "utf8", timeout: 1_000 });
    if (result.error || result.status !== 0) return {};
    const content = result.stdout;
    const env: Record<string, string> = {};
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const index = trimmed.indexOf("=");
      if (index <= 0) continue;
      env[trimmed.slice(0, index).trim()] = unquoteEnvValue(trimmed.slice(index + 1).trim());
    }
    return env;
  } catch {
    return {};
  }
}

function unquoteEnvValue(value: string) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

export function getConnectorStatus(provider: Connector) {
  const baseAccount = connectors.find((connector) => connector.id === provider);
  const account = baseAccount ? connectorAccountWithRuntimeStatus(baseAccount) : undefined;
  const state = connectorRuntime[provider];
  if (!account || !state) return undefined;
  const setup = provider === "wechat" ? normalizedWechatStatusSetup(state.setup) : state.setup;
  return {
    provider,
    status: account.status,
    lastSyncStatus: state.lastSyncStatus,
    lastError: isWechatSetup(setup) && setup.providerExecution === "succeeded" ? undefined : state.lastError,
    lastSyncedAt: state.lastSyncedAt,
    cursor: state.cursor,
    setup,
    recentRuns: state.recentRuns ?? [],
    configSummary: provider === "wechat" ? wechatConfigSummary() : provider === "email" ? emailConfigSummary() : provider === "rss" ? rssConfigSummary() : provider === "lark" ? larkConfigSummary() : undefined
  };
}

export async function getConnectorStatusWithReadiness(provider: Connector) {
  const status = getConnectorStatus(provider);
  if (!status) return undefined;
  const authSession = serializeConnectorAuthSession(provider);
  return {
    ...status,
    readiness: await connectorReadiness(provider),
    authSession
  };
}

function serializeConnectorAuthSession(provider: Connector) {
  const session = latestAuthSessionForConnector(provider);
  if (session) return serializeLarkAuthSession(session);
  return undefined;
}

function latestAuthSessionForConnector(provider: Connector) {
  if (provider === "lark") return larkAuthSessions.find((session) => !isLarkMailReadScope(session.scope));
  if (provider === "email" && emailConfigStore.mode === "lark_mail") {
    return larkAuthSessions.find((session) => isLarkMailReadScope(session.scope));
  }
  return undefined;
}

function isLarkMailReadScope(scope?: string) {
  return scope === LARK_MAIL_READ_SCOPE || scope === "mail:mail.read";
}

function serializeLarkAuthSession(session: LarkAuthSession | undefined) {
  if (!session) return undefined;
  return {
    sessionId: session.id,
    status: session.status,
    scope: session.scope,
    verificationUrl: session.verificationUrl,
    command: session.command,
    completionCommand: session.completionCommand,
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    error: session.error ? larkUserFacingErrorMessage(session.error) : undefined
  };
}

async function connectorReadiness(provider: Connector): Promise<ConnectorReadiness> {
  switch (provider) {
    case "wechat":
      return {
        availability: {
          status: "blocked",
          label: "Coming soon",
          reason: "WeChat is paused until managed local proxy and WTAPI session handling are stable.",
          remediation: "Use Email, Feishu/Lark, and RSS first; WeChat will return behind a managed local proxy."
        },
        localAutomation: localAutomationReadiness("wechat")
      };
    case "rss":
      return {
        polling: {
          status: "ready",
          label: "RSS polling",
          remediation: rssConfigStore.feeds.length ? undefined : "Add feed URLs, or use `NERVA_RSS_URL` for real smoke."
        }
      };
    case "email":
      return await emailReadiness();
    case "lark":
      return larkReadiness();
  }
}

async function larkReadiness(): Promise<ConnectorReadiness> {
  const cliPath = larkConfigStore.cliPath || "lark-cli";
  if (!isExecutableOnPath(cliPath)) {
    return {
      im: {
        status: "blocked",
        label: "Feishu/Lark IM",
        command: `${cliPath} doctor`,
        reason: "lark-cli is not executable from the configured path.",
        remediation: "Install and authenticate `lark-cli`, run `lark-cli doctor`, then set `NERVA_LARK_CLI_PATH` or the UI cli path."
      },
      imSend: {
        status: "blocked",
        label: "Feishu/Lark IM send",
        command: renderLarkCommandWithCliPath(cliPath, larkIMSendDryRunArgs()),
        reason: "lark-cli is not executable from the configured path.",
        remediation: "Install and authenticate `lark-cli`, then authorize Feishu/Lark IM send in Nerva."
      },
      calendar: {
        status: "blocked",
        label: "Feishu/Lark Calendar",
        command: renderLarkCommandWithCliPath(cliPath, larkCalendarAgendaArgs()),
        reason: "lark-cli is not executable from the configured path.",
        remediation: larkCalendarScopeRemediation()
      },
      calendarWrite: {
        status: "blocked",
        label: "Feishu/Lark Calendar write",
        command: [
          renderLarkCommandWithCliPath(cliPath, larkCalendarCreateDryRunArgs()),
          renderLarkCommandWithCliPath(cliPath, larkCalendarUpdateDryRunArgs())
        ].join(" && "),
        reason: "lark-cli is not executable from the configured path.",
        remediation: larkCalendarScopeRemediation()
      },
      localAutomation: localAutomationReadiness("lark")
    };
  }
  const imArgs = larkIMSyncArgs({ pageSize: "1" });
  const [im, imSendDryRun, calendar, calendarCreateDryRun, calendarUpdateDryRun] = await Promise.all([
    probeLarkCapability(imArgs),
    probeLarkCapability(larkIMSendDryRunArgs()),
    probeLarkCapability(larkCalendarAgendaArgs()),
    probeLarkCapability(larkCalendarCreateDryRunArgs()),
    probeLarkCapability(larkCalendarUpdateDryRunArgs())
  ]);
  const calendarWriteOk = calendarCreateDryRun.ok && calendarUpdateDryRun.ok;
  const calendarWriteError = calendarCreateDryRun.error ?? calendarUpdateDryRun.error;
  const calendarWriteCommand = [calendarCreateDryRun.command, calendarUpdateDryRun.command].join(" && ");
  const imReadAuthAction = isLarkImReadScopeError(im.error) ? larkAuthAction("im_read") : undefined;
  const imSendOk = imSendDryRun.ok;
  const imSendError = imSendDryRun.error;
  const imSendCommand = imSendDryRun.command;
  const imSendAuthAction = isLarkImSendScopeError(imSendError) ? larkAuthAction("im_send") : undefined;
  const calendarReadAuthAction = isLarkCalendarReadScopeError(calendar.error) ? larkAuthAction("calendar_read") : undefined;
  const calendarWriteAuthAction = isLarkCalendarWriteScopeError(calendarWriteError) ? larkAuthAction("calendar_write") : undefined;
  return {
    im: {
      status: im.ok ? "ready" : "blocked",
      label: "Feishu/Lark IM",
      command: im.command,
      reason: im.ok ? undefined : conciseLarkReadinessError(im.error, "Feishu/Lark IM check failed"),
      remediation: im.ok ? undefined : "Authorize Feishu/Lark IM read in Nerva, or run `lark-cli doctor` and retry the connector Test.",
      authAction: im.ok ? undefined : imReadAuthAction
    },
    imSend: {
      status: imSendOk ? "ready" : "blocked",
      label: "Feishu/Lark IM send",
      command: imSendCommand,
      reason: imSendOk ? undefined : conciseLarkReadinessError(imSendError, "Feishu/Lark IM send check failed"),
      remediation: imSendOk ? undefined : "Authorize Feishu/Lark IM send in Nerva, then retry the draft or connector action.",
      authAction: imSendOk ? undefined : imSendAuthAction
    },
    calendar: {
      status: calendar.ok ? "ready" : "blocked",
      label: "Feishu/Lark Calendar",
      command: calendar.command,
      reason: calendar.ok ? undefined : conciseLarkReadinessError(calendar.error, "Feishu/Lark Calendar check failed"),
      remediation: calendar.ok ? undefined : larkCalendarScopeRemediation(),
      authAction: calendar.ok ? undefined : calendarReadAuthAction
    },
    calendarWrite: {
      status: calendarWriteOk ? "ready" : "blocked",
      label: "Feishu/Lark Calendar write",
      command: calendarWriteCommand,
      reason: calendarWriteOk ? undefined : conciseLarkReadinessError(calendarWriteError, "Feishu/Lark Calendar write check failed"),
      remediation: calendarWriteOk ? undefined : larkCalendarScopeRemediation(),
      authAction: calendarWriteOk ? undefined : calendarWriteAuthAction
    },
    localAutomation: localAutomationReadiness("lark")
  };
}

function conciseLarkReadinessError(error: string | undefined, fallback: string) {
  const text = String(error || "").trim();
  if (!text) return fallback;
  if (/missing_scope/i.test(text)) {
    const scope = text.match(/(?:calendar:calendar\.event:[a-z_]+|im:message(?::[a-z_]+|\.[a-z_]+)|mail:mail\.[a-z_]+)/i)?.[0];
    return scope ? `Missing Feishu/Lark OAuth scope: ${scope}` : "Missing required Feishu/Lark OAuth scope.";
  }
  if (/ENOENT|not executable|no such file/i.test(text)) return "lark-cli is not executable from the configured path.";
  const firstMeaningfulLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("[lark-cli] [WARN]"));
  if (!firstMeaningfulLine) return fallback;
  return firstMeaningfulLine.length > 180 ? `${firstMeaningfulLine.slice(0, 180)}...` : firstMeaningfulLine;
}

function isLarkCalendarWriteScopeError(error: string | undefined) {
  return /missing_scope|calendar:calendar\.event:(create|update)|permission/i.test(String(error || ""));
}

function isLarkCalendarReadScopeError(error: string | undefined) {
  return /missing_scope|calendar:calendar\.event:read|permission/i.test(String(error || ""));
}

function isLarkImReadScopeError(error: string | undefined) {
  return /missing_scope|im:message:read|im[._:-]?read|permission/i.test(String(error || ""));
}

function isLarkImSendScopeError(error: string | undefined) {
  return /missing_scope|im:message(?::send|\.send_as_user)|im[._:-]?send|permission/i.test(String(error || ""));
}

function isLarkMailScopeError(error: string | undefined) {
  return /missing_scope|mail:mail\.read|mail:user_mailbox\.message|permission/i.test(String(error || ""));
}

async function emailReadiness(): Promise<ConnectorReadiness> {
  if ((emailConfigStore.mode ?? "forwarding") === "forwarding") {
    return {
      forwarding: {
        status: emailConfigStore.forwardingAlias
          ? emailConfigStore.verificationStatus === "verified"
            ? "ready"
            : "blocked"
          : "blocked",
        label: "Email forwarding",
        reason: emailConfigStore.forwardingAlias
          ? emailConfigStore.verificationStatus === "verified"
            ? undefined
            : "Waiting for the first forwarded verification or test email."
          : "Forwarding alias has not been created.",
        remediation: emailConfigStore.forwardingAlias
          ? "Add this address in Gmail forwarding settings or a mail filter, then forward one verification/test email."
          : "Enter the source mailbox and create a Nerva forwarding address."
      },
      inboundWebhook: {
        status: "ready",
        label: "Inbound email webhook",
        reason: "Webhook requires x-nerva-email-signature before accepting mail."
      }
    };
  }
  if (emailConfigStore.mode === "lark_mail") {
    const cliPath = emailConfigStore.larkCliPath ?? larkConfigStore.cliPath;
    const capability = await probeLarkMailCapability(cliPath);
    const mailAuthAction = isLarkMailScopeError(capability.error) ? larkAuthAction("mail_read") : undefined;
    return {
      larkMail: {
        status: capability.available ? "ready" : "blocked",
        label: "Feishu Mail via lark-cli",
        command: capability.command,
        reason: capability.available ? undefined : conciseLarkReadinessError(capability.error, "Feishu Mail capability check failed"),
        remediation: capability.available ? undefined : "Authorize Feishu Mail in Nerva, or configure an authenticated local bridge path.",
        authAction: capability.available ? undefined : mailAuthAction
      }
    };
  }
  const imapMissing = [
    { key: "NERVA_EMAIL_IMAP_HOST", value: emailConfigStore.imapHost },
    { key: "NERVA_EMAIL_IMAP_USER", value: emailConfigStore.imapUser },
    { key: "NERVA_EMAIL_IMAP_PASSWORD", value: emailConfigStore.imapPassword }
  ]
    .filter((item) => !item.value)
    .map((item) => item.key);
  const smtpMissing = [
    { key: "NERVA_EMAIL_SMTP_HOST", value: emailConfigStore.smtpHost },
    { key: "NERVA_EMAIL_SMTP_USER", value: emailConfigStore.smtpUser },
    { key: "NERVA_EMAIL_SMTP_PASSWORD", value: emailConfigStore.smtpPassword },
    { key: "NERVA_EMAIL_SMTP_FROM", value: emailConfigStore.smtpFrom }
  ]
    .filter((item) => !item.value)
    .map((item) => item.key);
  return {
    imap: {
      status: imapMissing.length ? "blocked" : "ready",
      label: "Email IMAP",
      missing: imapMissing,
      reason: imapMissing.length ? "IMAP read config is incomplete." : undefined,
      remediation: imapMissing.length ? "Run `npm run configure:email-real` from examples/nerva-inbox/web, or fill IMAP host/user/password in the Email card. Gmail requires an app password." : undefined
    },
    smtp: {
      status: smtpMissing.length ? "blocked" : "ready",
      label: "Email SMTP",
      missing: smtpMissing,
      reason: smtpMissing.length ? "SMTP send config is incomplete." : undefined,
      remediation: smtpMissing.length ? "Run `npm run configure:email-real` from examples/nerva-inbox/web, or fill SMTP host/user/password/from in the Email card. Gmail requires an app password." : undefined
    }
  };
}

function larkCalendarScopeRemediation() {
  return 'Click "Authorize in Feishu" in Nerva to open the Feishu/Lark OAuth page for calendar write access. CLI fallback: `lark-cli auth login --scope "calendar:calendar.event:read calendar:calendar.event:create calendar:calendar.event:update"`.';
}

function normalizedWechatStatusSetup(setup: ConnectorRuntimeState["setup"]) {
  if (!isWechatSetup(setup) || typeof setup.imageBase64 !== "string") return setup;
  const match = setup.imageBase64.match(/^data:image\/[^;]+;base64,(https?:\/\/.+)$/i);
  if (!match) return setup;
  return { ...setup, imageBase64: match[1] };
}

function isWechatSetup(setup: ConnectorRuntimeState["setup"]): setup is Extract<ConnectorSetupState, { setupType: "wechat_qrcode" }> {
  return setup?.setupType === "wechat_qrcode";
}

export async function testConnector(provider: Connector) {
  const account = connectors.find((connector) => connector.id === provider);
  if (!account) return undefined;
  if (account.status === "coming_soon") {
    const setup = createWechatComingSoonSetup();
    connectorRuntime[provider].setup = setup;
    return {
      ok: false,
      provider,
      availability: "coming_soon",
      message: `${account.label} is coming soon`,
      setup
    };
  }
  const modes: Record<Connector, string> = {
    wechat: "chuapi_fixture",
    lark: "lark_cli_fixture",
    rss: "feed_fixture",
    email: "imap_smtp_fixture"
  };
  const setup = connectorRuntime[provider].setup;
  let larkVersion: string | undefined;
  let larkError: string | undefined;
  let larkCapabilities:
    | Record<string, { ok: boolean; command: string; error?: string }>
    | undefined;
  if (provider === "lark") {
    try {
      const result = await execFileAsync(larkConfigStore.cliPath, ["--version"], { timeout: 4_000 });
      larkVersion = `${result.stdout}${result.stderr}`.trim();
    } catch (error) {
      larkError = error instanceof Error ? error.message : "lark-cli capability check failed";
    }
    larkCapabilities = {
      imRead: await probeLarkCapability(larkIMSyncArgs({ pageSize: "1" })),
      imSendDryRun: await probeLarkCapability(larkIMSendDryRunArgs()),
      calendarRead: await probeLarkCapability(larkCalendarAgendaArgs()),
      calendarCreateDryRun: await probeLarkCapability(larkCalendarCreateDryRunArgs()),
      calendarUpdateDryRun: await probeLarkCapability(larkCalendarUpdateDryRunArgs())
    };
  }
  let emailHealth:
    | {
        imapReachable: boolean;
        smtpReachable: boolean;
        smtpStartTlsAdvertised?: boolean;
      }
    | undefined;
  let larkMail:
    | {
        available: boolean;
        command: string;
        error?: string;
      }
    | undefined;
  if (provider === "email") {
    if (emailConfigStore.mode === "lark_mail") {
      larkMail = await probeLarkMailCapability(emailConfigStore.larkCliPath ?? larkConfigStore.cliPath);
    } else if ((emailConfigStore.mode ?? "forwarding") === "imap_smtp") {
      const smtpReachable = await canConnect(emailConfigStore.smtpHost, emailConfigStore.smtpPort);
      emailHealth = {
        imapReachable: await canConnect(emailConfigStore.imapHost, emailConfigStore.imapPort),
        smtpReachable,
        smtpStartTlsAdvertised:
          emailConfigStore.smtpStartTls && !emailConfigStore.smtpSecure && smtpReachable
            ? await smtpAdvertisesStartTLS(emailConfigStore.smtpHost, emailConfigStore.smtpPort)
            : undefined
      };
    }
  }
  const emailOk = Boolean(
    emailConfigStore.mode === "lark_mail"
      ? larkMail?.available
      : (emailConfigStore.mode ?? "forwarding") === "forwarding"
        ? emailConfigStore.forwardingAlias
        : emailHealth?.imapReachable &&
          emailHealth.smtpReachable &&
          (!emailConfigStore.smtpStartTls || emailConfigStore.smtpSecure || emailHealth.smtpStartTlsAdvertised)
  );
  return {
    ok: provider === "lark" ? !larkError && Object.values(larkCapabilities ?? {}).every((capability) => capability.ok) : provider === "email" ? emailOk : true,
    provider,
    mode: modes[provider],
    message: larkError ? `${account.label} connector check failed: ${larkError}` : `${account.label} connector contract is reachable`,
    setup,
    health: emailHealth,
    larkMail,
    bridge:
      provider === "lark"
        ? {
            required: true,
            capabilityCheck: createLarkCliSetup().capabilityCheck,
            cliInstalled: isExecutableOnPath(larkConfigStore.cliPath) && !larkError,
            version: larkVersion,
            error: larkError,
            capabilities: larkCapabilities
          }
        : undefined
  };
}

export async function startLarkAuth(input?: { scopeKind?: string; scope?: string }) {
  const scope = input?.scope?.trim() || larkAuthScopeForKind(input?.scopeKind);
  const cliPath = larkAuthCliPathForKind(input?.scopeKind);
  const startArgs = larkAuthArgsForKind(input?.scopeKind, "auth", "login", "--scope", scope, "--no-wait", "--json");
  const startCommand = renderLarkCommandWithCliPath(cliPath, startArgs);
  const result = await execFileAsync(cliPath, startArgs, { timeout: 8_000 });
  const parsed = parseJSONFromMixedOutput(`${result.stdout}${result.stderr}`) as Record<string, unknown>;
  const verificationUrl = stringField(parsed, "verification_url") ?? stringField(parsed, "verificationUrl");
  const deviceCode = stringField(parsed, "device_code") ?? stringField(parsed, "deviceCode");
  if (!verificationUrl || !deviceCode) {
    throw new Error("lark-cli auth login did not return a verification URL and device code");
  }
  const completionArgs = larkAuthArgsForKind(input?.scopeKind, "auth", "login", "--device-code", deviceCode);
  const completionCommand = renderLarkCommandWithCliPath(cliPath, completionArgs);
  const session: LarkAuthSession = {
    id: `lark-auth-${Date.now()}`,
    scope,
    status: "pending",
    verificationUrl,
    deviceCode,
    command: startCommand,
    completionCommand,
    startedAt: new Date().toISOString(),
    output: undefined as string | undefined,
    error: undefined as string | undefined
  };
  larkAuthSessions.unshift(session);
  const child = spawn(/* turbopackIgnore: true */ cliPath, completionArgs, { stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout?.on("data", (chunk) => {
    output += chunk.toString();
  });
  child.stderr?.on("data", (chunk) => {
    output += chunk.toString();
  });
  child.on("exit", (code) => {
    session.completedAt = new Date().toISOString();
    session.output = output.trim();
    session.status = code === 0 ? "completed" : "failed";
    if (code !== 0) session.error = output.trim() || `lark-cli auth completion exited with ${code}`;
  });
  child.on("error", (error) => {
    session.completedAt = new Date().toISOString();
    session.status = "failed";
    session.error = error.message;
  });
  auditLog.unshift({
    id: `audit-${session.id}`,
    action: "connector_auth",
    risk: "medium",
    detail: `Started Feishu/Lark OAuth device flow for ${scope}`,
    approval: "none",
    when: "now"
  });
  return {
    provider: "lark" as const,
    setupType: "local_cli_auth",
    status: session.status,
    sessionId: session.id,
    scope,
    verificationUrl,
    deviceCode,
    expiresIn: typeof parsed.expires_in === "number" ? parsed.expires_in : undefined,
    command: startCommand,
    completionCommand
  };
}

function larkAuthScopeForKind(scopeKind?: string) {
  if (scopeKind === "calendar_read") return "calendar:calendar.event:read";
  if (scopeKind === "calendar_write") return "calendar:calendar.event:read calendar:calendar.event:create calendar:calendar.event:update";
  if (scopeKind === "im_read") return "im:message:read";
  if (scopeKind === "im_send") return "im:message.send_as_user";
  if (scopeKind === "mail_read") return LARK_MAIL_READ_SCOPE;
  return "calendar:calendar.event:read calendar:calendar.event:create calendar:calendar.event:update";
}

function larkAuthCliPathForKind(scopeKind?: string) {
  if (scopeKind === "mail_read" && emailConfigStore.mode === "lark_mail") return emailConfigStore.larkCliPath || larkConfigStore.cliPath;
  return larkConfigStore.cliPath;
}

function larkAuthArgsForKind(scopeKind: string | undefined, ...args: string[]) {
  if (scopeKind === "mail_read" && emailConfigStore.mode === "lark_mail") return args;
  return larkArgs(...args);
}

export function getLatestLarkAuthSession() {
  return larkAuthSessions[0];
}

async function probeLarkMailCapability(cliPath: string) {
  const command = `${cliPath} mail --help`;
  try {
    await execFileAsync(cliPath, ["mail", "--help"], { timeout: 5_000 });
    return { available: true, command };
  } catch (error) {
    return { available: false, command, error: larkCLIErrorMessage(error) };
  }
}

async function probeLarkCapability(args: string[]) {
  const command = [larkConfigStore.cliPath, ...args].join(" ");
  try {
    await execFileAsync(larkConfigStore.cliPath, args, { timeout: 8_000 });
    return { ok: true, command };
  } catch (error) {
    return { ok: false, command, error: larkCLIErrorMessage(error) };
  }
}

async function canConnect(host?: string, port?: number) {
  if (!host || !port) return false;
  return new Promise<boolean>((resolve) => {
    const socket = new Socket();
    const finish = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(2_000);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, host);
  });
}

async function smtpAdvertisesStartTLS(host?: string, port?: number) {
  if (!host || !port) return false;
  const client = await createLineClient({ host, port, secure: false });
  try {
    await client.readUntil(/^220/m);
    const ehlo = await client.command("EHLO nerva.local", /^250[\s-]/m);
    await client.command("QUIT", /^221|^250/m).catch(() => undefined);
    return /\bSTARTTLS\b/i.test(ehlo);
  } catch {
    return false;
  } finally {
    client.close();
  }
}

const connectorSyncs = new Map<Connector, Promise<unknown>>();

export function syncConnector(provider: Connector, options?: ConnectorSyncOptions): ReturnType<typeof syncConnectorOnce> {
  const running = connectorSyncs.get(provider);
  if (running) return running as ReturnType<typeof syncConnectorOnce>;
  const promise = syncConnectorOnce(provider, options).finally(() => connectorSyncs.delete(provider));
  connectorSyncs.set(provider, promise);
  return promise;
}

async function syncConnectorOnce(provider: Connector, options?: ConnectorSyncOptions) {
  const account = connectors.find((connector) => connector.id === provider);
  const state = connectorRuntime[provider];
  const fixture = connectorFixtures[provider];
  if (!account || !state || !fixture) return undefined;
  if (PRODUCTION && provider === "email" && emailConfigStore.mode !== "forwarding" && emailConfigStore.mode !== "lark_mail") {
    return { error: "IMAP ingestion is not production-ready; use email forwarding", httpStatus: 409 };
  }
  if (account.status === "coming_soon") {
    const auditEntry: Activity = {
      id: `audit-sync-${provider}-skipped-${Date.now()}`,
      action: "connector_sync_skipped",
      risk: "low",
      detail: `Skipped ${account.label} sync because the connector is coming soon`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.setup = createWechatComingSoonSetup();
    state.lastSyncStatus = "idle";
    state.lastError = undefined;
    return {
      provider,
      skipped: true,
      reason: "coming_soon",
      workerOutput: {
        auditLog: auditEntry
      },
      cursor: state.cursor,
      run: {
        id: `run-${provider}-skipped-${Date.now()}`,
        provider,
        status: "skipped",
        itemCount: 0
      }
    };
  }

  state.lastSyncStatus = "running";
  const cursorBefore = state.cursor;
  const startedAt = new Date().toISOString();
  state.runCount += 1;
  if (provider === "rss") return syncRSSConnectorBatch(account, state);
  if (provider === "lark") return syncLarkConnectorBatch(account, state, options, { cursorBefore, startedAt });
  if (provider === "email" && emailConfigStore.mode === "lark_mail") return syncLarkMailConnectorBatch(account, state, { cursorBefore, startedAt });
  let syncError: string | undefined;
  const configuredItem = await readConfiguredSyncItem(provider, options).catch((error) => {
    syncError = error instanceof Error ? error.message : "configured connector sync failed";
    state.lastError = syncError;
    return undefined;
  });
  if (!configuredItem && !syncError) {
    const auditEntry: Activity = {
      id: `audit-sync-${provider}-empty-${state.runCount}`,
      action: "connector_sync_empty",
      risk: "low",
      detail: `Synced ${account.label} ${options?.kind ?? "default"} source with no new items`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.cursor = `${provider}_cursor_${state.runCount}`;
    state.lastSyncStatus = "succeeded";
    state.lastError = undefined;
    state.lastSyncedAt = new Date().toISOString();
    return {
      provider,
      workerOutput: {
        auditLog: auditEntry
      },
      cursor: state.cursor,
      run: {
        id: `run-${provider}-empty-${state.runCount}`,
        provider,
        status: "succeeded",
        itemCount: 0
      }
    };
  }
  if (!configuredItem) {
    const authAction = larkAuthActionForSyncError(provider, options, syncError);
    const auditEntry: Activity = {
      id: `audit-sync-${provider}-failed-${Date.now()}`,
      action: "connector_sync_failed",
      risk: "low",
      detail: `Failed ${account.label} ${options?.kind ?? "default"} sync: ${syncError ?? "no provider item"}${authAction ? ` · Feishu authorization required: ${authAction.endpoint} (${authAction.scopeKind})` : ""}`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.lastSyncStatus = "failed";
    return {
      provider,
      error: syncError ?? "No configured provider item returned",
      ...(authAction ? { authAction } : {}),
      workerOutput: {
        auditLog: auditEntry,
        ...(authAction ? { authAction } : {})
      },
      cursor: state.cursor,
      run: {
        id: `run-${provider}-failed-${state.runCount}`,
        provider,
        status: "failed",
        itemCount: 0
      },
      httpStatus: 502
    };
  }
  const providerId = configuredItem?.providerId ?? `${provider}_fixture_${state.runCount}`;
  const inboxItemId = configuredItem ? `sync-${provider}-${stableProviderId(providerId)}` : `sync-${provider}-${state.runCount}`;
  const existingInboxItem = messages.find((message) => message.id === inboxItemId);
  if (existingInboxItem) {
    existingInboxItem.connectorContext = configuredItem?.metadata ?? existingInboxItem.connectorContext;
    const sourceItem = {
      id: `source-${provider}-${state.runCount}`,
      connectorAccountId: provider,
      provider,
      providerId,
      sourceKind: configuredItem?.sourceKind ?? "message",
      receivedAt: configuredItem?.receivedAt ?? new Date().toISOString(),
      metadata: configuredItem?.metadata
    };
    const auditEntry: Activity = {
      id: `audit-sync-${provider}-duplicate-${state.runCount}`,
      action: "connector_sync_duplicate",
      risk: "low",
      detail: `Skipped duplicate ${account.label} item "${existingInboxItem.subject}" from provider item ${providerId}`,
      approval: "none",
      when: "now",
      ref: existingInboxItem.id
    };
    auditLog.unshift(auditEntry);
    state.cursor = `${provider}_cursor_${state.runCount}`;
    state.lastSyncStatus = "succeeded";
    state.lastError = undefined;
    state.lastSyncedAt = new Date().toISOString();
    return {
      provider,
      workerOutput: {
        sourceItem,
        normalizedInboxItem: existingInboxItem,
        auditLog: auditEntry,
        command: configuredItem?.command
      },
      cursor: state.cursor,
      run: {
        id: `run-${provider}-duplicate-${state.runCount}`,
        provider,
        status: "succeeded",
        itemCount: 0
      }
    };
  }
  const inboxItem: Message = {
    id: inboxItemId,
    group: configuredItem?.group ?? fixture.group,
    source: provider,
    from: null,
    subject: configuredItem?.subject ?? fixture.subject,
    summary: configuredItem?.summary ?? fixture.summary,
    action: configuredItem?.action ?? fixture.action,
    risk: configuredItem?.risk ?? fixture.risk,
    when: "now",
    tags: configuredItem?.tags ?? fixture.tags,
    connectorContext: configuredItem?.metadata,
    needsDraft: configuredItem?.needsDraft ?? fixture.needsDraft,
    needsDecision: configuredItem?.needsDecision ?? fixture.needsDecision
  };
  const sourceItem = {
    id: `source-${provider}-${state.runCount}`,
    connectorAccountId: provider,
    provider,
    providerId,
    sourceKind: configuredItem?.sourceKind ?? "message",
    receivedAt: configuredItem?.receivedAt ?? new Date().toISOString(),
    metadata: configuredItem?.metadata
  };
  const auditEntry: Activity = {
    id: `audit-sync-${provider}-${state.runCount}`,
    action: "connector_sync",
    risk: "low",
    detail: `Synced ${account.label} item "${inboxItem.subject}" from provider item ${providerId}`,
    approval: "none",
    when: "now",
    ref: inboxItem.id
  };

  messages.unshift(inboxItem);
  auditLog.unshift(auditEntry);
  state.cursor = `${provider}_cursor_${state.runCount}`;
  state.lastSyncStatus = "succeeded";
  state.lastError = undefined;
  state.lastSyncedAt = new Date().toISOString();

  return {
    provider,
    workerOutput: {
      sourceItem,
      normalizedInboxItem: inboxItem,
      auditLog: auditEntry,
      command: configuredItem?.command
    },
    cursor: state.cursor,
    run: {
      id: `run-${provider}-${state.runCount}`,
      provider,
      status: "succeeded",
      itemCount: 1
    }
  };
}

async function syncLarkConnectorBatch(
  account: ConnectorAccount,
  state: ConnectorRuntimeState,
  options: ConnectorSyncOptions | undefined,
  runContext: { cursorBefore: string; startedAt: string }
) {
  let configuredItems: ConfiguredSyncItem[];
  let syncError: string | undefined;
  try {
    configuredItems = await readLarkCLISyncItems(options);
  } catch (error) {
    syncError = error instanceof Error ? error.message : "configured connector sync failed";
    state.lastError = syncError;
    configuredItems = [];
  }
  if (syncError) {
    const authAction = larkAuthActionForSyncError("lark", options, syncError);
    const auditEntry: Activity = {
      id: `audit-sync-lark-failed-${Date.now()}`,
      action: "connector_sync_failed",
      risk: "low",
      detail: `Failed ${account.label} ${options?.kind ?? "default"} sync: ${syncError}${authAction ? ` · Feishu authorization required: ${authAction.endpoint} (${authAction.scopeKind})` : ""}`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.lastSyncStatus = "failed";
    const run = recordConnectorRun(state, {
      id: `run-lark-failed-${state.runCount}`,
      provider: "lark",
      status: "failed",
      cursorBefore: runContext.cursorBefore,
      cursorAfter: state.cursor,
      itemCount: 0,
      error: syncError,
      startedAt: runContext.startedAt
    });
    return {
      provider: "lark" as const,
      error: syncError,
      ...(authAction ? { authAction } : {}),
      workerOutput: {
        auditLog: auditEntry,
        auditLogs: [auditEntry],
        normalizedInboxItems: [],
        ...(authAction ? { authAction } : {})
      },
      cursor: state.cursor,
      run,
      httpStatus: 502
    };
  }
  if (!configuredItems.length) {
    const auditEntry: Activity = {
      id: `audit-sync-lark-empty-${state.runCount}-${Date.now()}-${auditLog.length}`,
      action: "connector_sync_empty",
      risk: "low",
      detail: `Synced ${account.label} ${options?.kind ?? "default"} source with no new items`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.cursor = `lark_cursor_${state.runCount}`;
    state.lastSyncStatus = "succeeded";
    state.lastError = undefined;
    state.lastSyncedAt = new Date().toISOString();
    const run = recordConnectorRun(state, {
      id: `run-lark-empty-${state.runCount}`,
      provider: "lark",
      status: "succeeded",
      cursorBefore: runContext.cursorBefore,
      cursorAfter: state.cursor,
      itemCount: 0,
      startedAt: runContext.startedAt
    });
    return {
      provider: "lark" as const,
      workerOutput: {
        auditLog: auditEntry,
        auditLogs: [auditEntry],
        normalizedInboxItems: []
      },
      cursor: state.cursor,
      run
    };
  }

  const sourceItems: Array<Record<string, unknown>> = [];
  const inboxItems: Message[] = [];
  const newInboxItems: Message[] = [];
  const auditEntries: Activity[] = [];
  for (const item of configuredItems) {
    const providerId = item.providerId;
    const inboxItemId = `sync-lark-${stableProviderId(providerId)}`;
    const sourceItem = {
      id: `source-lark-${state.runCount}-${sourceItems.length + 1}`,
      connectorAccountId: "lark",
      provider: "lark",
      providerId,
      sourceKind: item.sourceKind,
      receivedAt: item.receivedAt ?? new Date().toISOString(),
      metadata: item.metadata
    };
    sourceItems.push(sourceItem);
    const existingInboxItem = messages.find((message) => message.id === inboxItemId);
    if (existingInboxItem) {
      existingInboxItem.connectorContext = item.metadata ?? existingInboxItem.connectorContext;
      existingInboxItem.originalText = item.originalText ?? existingInboxItem.originalText;
      existingInboxItem.summary = item.summary || existingInboxItem.summary;
      inboxItems.push(existingInboxItem);
      auditEntries.push({
        id: `audit-sync-lark-duplicate-${state.runCount}-${auditEntries.length + 1}`,
        action: "connector_sync_duplicate",
        risk: "low",
        detail: `Skipped duplicate ${account.label} item "${existingInboxItem.subject}" from provider item ${providerId}`,
        approval: "none",
        when: "now",
        ref: existingInboxItem.id
      });
      continue;
    }
    const inboxItem: Message = {
      id: inboxItemId,
      group: item.group,
      source: "lark",
      from: null,
      subject: item.subject,
      summary: item.summary,
      action: item.action,
      risk: item.risk,
      when: "now",
      tags: item.tags,
      connectorContext: item.metadata,
      originalText: item.originalText,
      needsDraft: item.needsDraft,
      needsDecision: item.needsDecision
    };
    inboxItems.push(inboxItem);
    newInboxItems.push(inboxItem);
    auditEntries.push({
      id: `audit-sync-lark-${state.runCount}-${auditEntries.length + 1}`,
      action: "connector_sync",
      risk: "low",
      detail: `Synced ${account.label} item "${inboxItem.subject}" from provider item ${providerId}`,
      approval: "none",
      when: "now",
      ref: inboxItem.id
    });
  }

  if (newInboxItems.length) messages.unshift(...newInboxItems);
  auditLog.unshift(...auditEntries);
  state.cursor = `lark_cursor_${state.runCount}`;
  state.lastSyncStatus = "succeeded";
  state.lastError = undefined;
  state.lastSyncedAt = new Date().toISOString();

  const run = recordConnectorRun(state, {
    id: `run-lark-${state.runCount}`,
    provider: "lark",
    status: "succeeded",
    cursorBefore: runContext.cursorBefore,
    cursorAfter: state.cursor,
    itemCount: newInboxItems.length,
    startedAt: runContext.startedAt
  });

  return {
    provider: "lark" as const,
    workerOutput: {
      sourceItem: sourceItems[0],
      sourceItems,
      normalizedInboxItem: inboxItems[0],
      normalizedInboxItems: inboxItems,
      auditLog: auditEntries[0],
      auditLogs: auditEntries,
      command: configuredItems[0]?.command
    },
    cursor: state.cursor,
    run
  };
}

async function syncLarkMailConnectorBatch(
  account: ConnectorAccount,
  state: ConnectorRuntimeState,
  runContext: { cursorBefore: string; startedAt: string }
) {
  let configuredItems: ConfiguredSyncItem[];
  let syncError: string | undefined;
  try {
    configuredItems = await readLarkMailMessages();
  } catch (error) {
    syncError = error instanceof Error ? error.message : "configured connector sync failed";
    state.lastError = syncError;
    configuredItems = [];
  }
  if (syncError) {
    const authAction = /mail:mail\.read|mail:user_mailbox\.message|missing_scope|permission/i.test(syncError) ? larkAuthAction("mail_read") : undefined;
    const auditEntry: Activity = {
      id: `audit-sync-email-lark-mail-failed-${Date.now()}`,
      action: "connector_sync_failed",
      risk: "low",
      detail: `Failed ${account.label} lark_mail sync: ${syncError}${authAction ? ` · Feishu authorization required: ${authAction.endpoint} (${authAction.scopeKind})` : ""}`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.lastSyncStatus = "failed";
    const run = recordConnectorRun(state, {
      id: `run-email-lark-mail-failed-${state.runCount}`,
      provider: "email",
      status: "failed",
      cursorBefore: runContext.cursorBefore,
      cursorAfter: state.cursor,
      itemCount: 0,
      error: syncError,
      startedAt: runContext.startedAt
    });
    return {
      provider: "email" as const,
      error: syncError,
      ...(authAction ? { authAction } : {}),
      workerOutput: {
        auditLog: auditEntry,
        auditLogs: [auditEntry],
        normalizedInboxItems: [],
        ...(authAction ? { authAction } : {})
      },
      cursor: state.cursor,
      run,
      httpStatus: 502
    };
  }
  if (!configuredItems.length) {
    const auditEntry: Activity = {
      id: `audit-sync-email-lark-mail-empty-${state.runCount}`,
      action: "connector_sync_empty",
      risk: "low",
      detail: `Synced ${account.label} lark_mail source with no new items`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.cursor = `email_cursor_${state.runCount}`;
    state.lastSyncStatus = "succeeded";
    state.lastError = undefined;
    state.lastSyncedAt = new Date().toISOString();
    const run = recordConnectorRun(state, {
      id: `run-email-lark-mail-empty-${state.runCount}`,
      provider: "email",
      status: "succeeded",
      cursorBefore: runContext.cursorBefore,
      cursorAfter: state.cursor,
      itemCount: 0,
      startedAt: runContext.startedAt
    });
    return {
      provider: "email" as const,
      workerOutput: {
        auditLog: auditEntry,
        auditLogs: [auditEntry],
        normalizedInboxItems: []
      },
      cursor: state.cursor,
      run
    };
  }

  const sourceItems: Array<Record<string, unknown>> = [];
  const inboxItems: Message[] = [];
  const newInboxItems: Message[] = [];
  const auditEntries: Activity[] = [];
  for (const item of configuredItems) {
    const providerId = item.providerId;
    const inboxItemId = `sync-email-${stableProviderId(providerId)}`;
    const sourceItem = {
      id: `source-email-lark-mail-${state.runCount}-${sourceItems.length + 1}`,
      connectorAccountId: "email",
      provider: "email",
      providerId,
      sourceKind: item.sourceKind,
      receivedAt: item.receivedAt ?? new Date().toISOString(),
      metadata: item.metadata
    };
    sourceItems.push(sourceItem);
    const existingInboxItem = messages.find((message) => message.id === inboxItemId);
    if (existingInboxItem) {
      existingInboxItem.connectorContext = item.metadata ?? existingInboxItem.connectorContext;
      inboxItems.push(existingInboxItem);
      auditEntries.push({
        id: `audit-sync-email-lark-mail-duplicate-${state.runCount}-${auditEntries.length + 1}`,
        action: "connector_sync_duplicate",
        risk: "low",
        detail: `Skipped duplicate ${account.label} lark_mail item "${existingInboxItem.subject}" from provider item ${providerId}`,
        approval: "none",
        when: "now",
        ref: existingInboxItem.id
      });
      continue;
    }
    const inboxItem: Message = {
      id: inboxItemId,
      group: item.group,
      source: "email",
      from: null,
      subject: item.subject,
      summary: item.summary,
      action: item.action,
      risk: item.risk,
      when: "now",
      tags: item.tags,
      connectorContext: item.metadata,
      needsDraft: item.needsDraft,
      needsDecision: item.needsDecision
    };
    inboxItems.push(inboxItem);
    newInboxItems.push(inboxItem);
    auditEntries.push({
      id: `audit-sync-email-lark-mail-${state.runCount}-${auditEntries.length + 1}`,
      action: "connector_sync",
      risk: "low",
      detail: `Synced ${account.label} lark_mail item "${inboxItem.subject}" from provider item ${providerId}`,
      approval: "none",
      when: "now",
      ref: inboxItem.id
    });
  }

  if (newInboxItems.length) messages.unshift(...newInboxItems);
  auditLog.unshift(...auditEntries);
  state.cursor = `email_cursor_${state.runCount}`;
  state.lastSyncStatus = "succeeded";
  state.lastError = undefined;
  state.lastSyncedAt = new Date().toISOString();

  const run = recordConnectorRun(state, {
    id: `run-email-lark-mail-${state.runCount}`,
    provider: "email",
    status: "succeeded",
    cursorBefore: runContext.cursorBefore,
    cursorAfter: state.cursor,
    itemCount: newInboxItems.length,
    startedAt: runContext.startedAt
  });

  return {
    provider: "email" as const,
    workerOutput: {
      sourceItem: sourceItems[0],
      sourceItems,
      normalizedInboxItem: inboxItems[0],
      normalizedInboxItems: inboxItems,
      auditLog: auditEntries[0],
      auditLogs: auditEntries,
      command: configuredItems[0]?.command
    },
    cursor: state.cursor,
    run
  };
}

function recordConnectorRun(
  state: ConnectorRuntimeState,
  run: Omit<ConnectorRunRecord, "finishedAt">
): ConnectorRunRecord {
  const record = {
    ...run,
    finishedAt: new Date().toISOString()
  };
  state.recentRuns = [record, ...(state.recentRuns ?? [])].slice(0, 10);
  return record;
}

async function syncRSSConnectorBatch(account: ConnectorAccount, state: ConnectorRuntimeState) {
  let configuredItems: ConfiguredSyncItem[];
  let syncError: string | undefined;
  try {
    configuredItems = await readRSSFeedItems();
  } catch (error) {
    syncError = error instanceof Error ? error.message : "configured connector sync failed";
    state.lastError = syncError;
    configuredItems = [];
  }
  if (syncError) {
    const auditEntry: Activity = {
      id: `audit-sync-rss-failed-${Date.now()}`,
      action: "connector_sync_failed",
      risk: "low",
      detail: `Failed ${account.label} default sync: ${syncError}`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.lastSyncStatus = "failed";
    return {
      provider: "rss" as const,
      error: syncError,
      workerOutput: {
        auditLog: auditEntry,
        auditLogs: [auditEntry],
        normalizedInboxItems: []
      },
      cursor: state.cursor,
      run: {
        id: `run-rss-failed-${state.runCount}`,
        provider: "rss" as const,
        status: "failed",
        itemCount: 0
      },
      httpStatus: 502
    };
  }
  if (!configuredItems.length) {
    const auditEntry: Activity = {
      id: `audit-sync-rss-empty-${state.runCount}`,
      action: "connector_sync_empty",
      risk: "low",
      detail: `Synced ${account.label} default source with no new items`,
      approval: "none",
      when: "now"
    };
    auditLog.unshift(auditEntry);
    state.cursor = `rss_cursor_${state.runCount}`;
    state.lastSyncStatus = "succeeded";
    state.lastError = undefined;
    state.lastSyncedAt = new Date().toISOString();
    return {
      provider: "rss" as const,
      workerOutput: {
        auditLog: auditEntry,
        auditLogs: [auditEntry],
        normalizedInboxItems: []
      },
      cursor: state.cursor,
      run: {
        id: `run-rss-empty-${state.runCount}`,
        provider: "rss" as const,
        status: "succeeded",
        itemCount: 0
      }
    };
  }

  const sourceItems: Array<Record<string, unknown>> = [];
  const inboxItems: Message[] = [];
  const newInboxItems: Message[] = [];
  const auditEntries: Activity[] = [];
  configuredItems.forEach((item, index) => {
    const providerId = item.providerId;
    const inboxItemId = `sync-rss-${stableProviderId(providerId)}`;
    const existingInboxItem = messages.find((message) => message.id === inboxItemId);
    const sourceItem = {
      id: `source-rss-${state.runCount}-${index + 1}`,
      connectorAccountId: "rss",
      provider: "rss",
      providerId,
      sourceKind: "feed_item",
      receivedAt: item.receivedAt ?? new Date().toISOString()
    };
    sourceItems.push(sourceItem);
    if (existingInboxItem) {
      existingInboxItem.externalUrl = item.externalUrl ?? existingInboxItem.externalUrl ?? providerId;
      existingInboxItem.originalText = item.originalText ?? existingInboxItem.originalText;
      existingInboxItem.summary = item.summary || existingInboxItem.summary;
      inboxItems.push(existingInboxItem);
      auditEntries.push({
        id: `audit-sync-rss-duplicate-${state.runCount}-${index + 1}`,
        action: "connector_sync_duplicate",
        risk: "low",
        detail: `Skipped duplicate ${account.label} item "${existingInboxItem.subject}" from provider item ${providerId}`,
        approval: "none",
        when: "now",
        ref: existingInboxItem.id
      });
      return;
    }
    const inboxItem: Message = {
      id: inboxItemId,
      group: item.group,
      source: "rss",
      from: null,
      subject: item.subject,
      summary: item.summary,
      action: item.action,
      risk: item.risk,
      when: "now",
      tags: item.tags,
      externalUrl: item.externalUrl ?? providerId,
      originalText: item.originalText,
      needsDraft: item.needsDraft,
      needsDecision: item.needsDecision
    };
    inboxItems.push(inboxItem);
    newInboxItems.push(inboxItem);
    auditEntries.push({
      id: `audit-sync-rss-${state.runCount}-${index + 1}`,
      action: "connector_sync",
      risk: "low",
      detail: `Synced ${account.label} item "${inboxItem.subject}" from provider item ${providerId}`,
      approval: "none",
      when: "now",
      ref: inboxItem.id
    });
  });

  const newestItem = configuredItems[0];
  rssConfigStore.lastItem = {
    title: newestItem.subject,
    url: newestItem.externalUrl ?? newestItem.providerId,
    providerId: newestItem.providerId,
    receivedAt: newestItem.receivedAt
  };
  if (newInboxItems.length) messages.unshift(...newInboxItems);
  auditLog.unshift(...auditEntries);
  state.cursor = `rss_cursor_${state.runCount}`;
  for (const item of configuredItems) rssConfigStore.seenIds.add(item.providerId);
  state.lastSyncStatus = "succeeded";
  state.lastError = undefined;
  state.lastSyncedAt = new Date().toISOString();

  return {
    provider: "rss" as const,
    workerOutput: {
      sourceItem: sourceItems[0],
      sourceItems,
      normalizedInboxItem: inboxItems[0],
      normalizedInboxItems: inboxItems,
      auditLog: auditEntries[0],
      auditLogs: auditEntries
    },
    cursor: state.cursor,
    run: {
      id: `run-rss-${state.runCount}`,
      provider: "rss" as const,
      status: "succeeded",
      itemCount: newInboxItems.length
    }
  };
}

async function readConfiguredSyncItem(provider: Connector, options?: ConnectorSyncOptions): Promise<ConfiguredSyncItem | undefined> {
  switch (provider) {
    case "rss":
      return readRSSFeedItem();
    case "lark":
      if (options?.kind === "calendar") return readLarkCLICalendarEvent(options);
      return readLarkCLIMessage();
    case "email":
      if (emailConfigStore.mode === "lark_mail") return readLarkMailMessage();
      if ((emailConfigStore.mode ?? "forwarding") === "forwarding") return undefined;
      return readEmailFixtureMessage();
    case "wechat":
      return undefined;
  }
}

async function readRSSFeedItem(): Promise<ConfiguredSyncItem | undefined> {
  return (await readRSSFeedItems())[0];
}

async function readRSSFeedItems(): Promise<ConfiguredSyncItem[]> {
  const items: ConfiguredSyncItem[] = [];
  const seen = new Set(rssConfigStore.seenIds);
  for (const feed of rssConfigStore.feeds) {
    const xml = await fetchPublicText(feed.url);
    const rawItems = [...allXMLBlocks(xml, "item"), ...allXMLBlocks(xml, "entry")];
    for (const rawItem of rawItems) {
      const title = xmlText(rawItem, "title") || feed.title || "RSS feed item";
      const link = xmlText(rawItem, "link") || xmlAttr(rawItem, "link", "href") || feed.url;
      const guid = xmlText(rawItem, "guid") || xmlText(rawItem, "id") || link || title;
      if (seen.has(guid)) continue;
      if (items.length >= 50) return items;
      seen.add(guid);
      const descriptionText = xmlText(rawItem, "description") || xmlText(rawItem, "summary");
      const contentText = xmlText(rawItem, "content:encoded") || xmlText(rawItem, "content");
      const fallbackText = `Fetched from ${feed.title ?? feed.url}`;
      const sourcePageText = items.length < 5 ? await fetchReadableSourceText(link, title).catch(() => undefined) : undefined;
      const originalText = composeFeedOriginalText({
        title,
        description: descriptionText,
        content: contentText,
        sourcePageText,
        sourceUrl: link
      });
      const summary = await summarizeFeedText({ title, sourceUrl: link, originalText, allowCodex: items.length === 0 });
      const receivedAt = safeISODate(xmlText(rawItem, "pubDate") || xmlText(rawItem, "updated") || xmlText(rawItem, "published"));
      items.push({
        providerId: guid,
        sourceKind: "feed_item" as const,
        receivedAt,
        externalUrl: link,
        subject: title,
        summary,
        originalText,
        action: "Save to read later.",
        risk: "low" as Risk,
        group: "later" as Message["group"],
        tags: ["RSS", feed.title ?? "Feed"]
      });
    }
  }
  return items;
}

async function readLarkCLISyncItems(options?: ConnectorSyncOptions): Promise<ConfiguredSyncItem[]> {
  if (options?.kind === "calendar") return readLarkCLICalendarEvents(options);
  return readLarkCLIMessages();
}

async function readLarkCLIMessage(): Promise<ConfiguredSyncItem | undefined> {
  return (await readLarkCLIMessages())[0];
}

async function readLarkCLIMessages(): Promise<ConfiguredSyncItem[]> {
  if (!isExecutableOnPath(larkConfigStore.cliPath)) return [];
  const args = larkIMSyncArgs({ pageSize: "20" });
  const command = [larkConfigStore.cliPath, ...args].join(" ");
  const result = await execFileAsync(larkConfigStore.cliPath, args, { timeout: 5_000 });
  const output = `${result.stdout}${result.stderr}`.trim();
  const body = parseJSONFromMixedOutput(output) as {
    messages?: Array<Record<string, unknown>>;
    items?: Array<Record<string, unknown>>;
    data?: { items?: Array<Record<string, unknown>>; messages?: Array<Record<string, unknown>> };
  };
  const rawMessages = body.messages ?? body.items ?? body.data?.messages ?? body.data?.items ?? [];
  await ensureLarkSelfIdentity();
  const chatReplyBoundary = larkLastSelfMessageCursorByChat(rawMessages);
  const eligibleMessages = rawMessages.filter((message) => !larkShouldSkipMessage(message, chatReplyBoundary));
  await hydrateLarkSenderNames(eligibleMessages);
  const recentByChat = await readRecentLarkMessagesByChat(eligibleMessages);
  const items: ConfiguredSyncItem[] = [];
  eligibleMessages.forEach((message, index) => {
    const text = larkMessageText(message);
    if (!text) return;
    const messageId = larkMessageId(message);
    const chatId = larkChatId(message);
    const senderId = larkSenderId(message);
    const sender = larkResolvedSenderName(message);
    const senderType = larkSenderType(message);
    const chatType = larkChatType(message);
    const chatName = larkChatName(message);
    const createdAt = larkMessageCreatedAt(message);
    const recentMessages = chatId ? recentByChat.get(chatId) ?? [] : [];
    const originalText = composeLarkOriginalText({
      sender,
      chatId,
      chatName,
      chatType,
      messageId,
      createdAt,
      text,
      recentMessages
    });
    items.push({
      providerId: messageId ?? chatId ?? `lark-cli-message-${index + 1}`,
      sourceKind: "message" as const,
      subject: text,
      summary: sender ? `${sender}: ${text}` : text,
      action: "Review Feishu/Lark message and decide whether to reply.",
      risk: "medium" as Risk,
      group: "decide" as Message["group"],
      tags: ["Feishu", "Lark CLI"],
      command,
      originalText,
      metadata: compactStringRecord({
        sourceKind: "message",
        chatId,
        messageId,
        sender,
        senderId,
        senderType,
        chatType,
        chatName,
        createdAt,
        command,
        recentMessages: recentMessages.length ? JSON.stringify(recentMessages) : undefined
      })
    });
    updateLarkProcessedCursor(chatId, createdAt ?? messageId);
  });
  return items;
}

async function readLarkCLICalendarEvent(options?: ConnectorSyncOptions): Promise<ConfiguredSyncItem | undefined> {
  return (await readLarkCLICalendarEvents(options))[0];
}

async function readLarkCLICalendarEvents(options?: ConnectorSyncOptions): Promise<ConfiguredSyncItem[]> {
  if (!isExecutableOnPath(larkConfigStore.cliPath)) return [];
  const args = larkCalendarAgendaArgs(options);
  const command = [larkConfigStore.cliPath, ...args].join(" ");
  const result = await execFileAsync(larkConfigStore.cliPath, args, { timeout: 8_000 }).catch((error) => {
    throw new Error(larkCLIErrorMessage(error));
  });
  const output = `${result.stdout}${result.stderr}`.trim();
  const body = parseJSONFromMixedOutput(output) as {
    events?: Array<Record<string, unknown>>;
    items?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>> | { events?: Array<Record<string, unknown>>; items?: Array<Record<string, unknown>> };
  };
  const rawEvents = body.events ??
    body.items ??
    (Array.isArray(body.data) ? body.data : body.data?.events ?? body.data?.items) ??
    [];
  return rawEvents.map((event, index) => {
    const title = stringField(event, "title") ?? stringField(event, "summary") ?? stringField(event, "subject") ?? "Lark calendar event";
    const eventId = stringField(event, "id") ?? stringField(event, "event_id") ?? stringField(event, "eventId");
    const start = larkEventTime(event, "start");
    const end = larkEventTime(event, "end");
    const calendarId = stringField(event, "calendar_id") ?? stringField(event, "calendarId") ?? stringField(event, "organizer_calendar_id");
    const location = stringField(event, "location");
    const appLink = stringField(event, "app_link") ?? stringField(event, "appLink");
    const meetingUrl = typeof event.vchat === "object" && event.vchat
      ? stringField(event.vchat as Record<string, unknown>, "meeting_url") ?? stringField(event.vchat as Record<string, unknown>, "meetingUrl")
      : undefined;
    const organizer = typeof event.event_organizer === "object" && event.event_organizer
      ? stringField(event.event_organizer as Record<string, unknown>, "display_name") ?? stringField(event.event_organizer as Record<string, unknown>, "displayName")
      : undefined;
    const originalText = [
      "# Feishu/Lark calendar event",
      `Title: ${title}`,
      start ? `Starts: ${start}` : "",
      end ? `Ends: ${end}` : "",
      location ? `Location: ${location}` : "",
      organizer ? `Organizer: ${organizer}` : "",
      meetingUrl ? `Meeting: ${meetingUrl}` : "",
      appLink ? `Open in Feishu: ${appLink}` : "",
      eventId ? `Event ID: ${eventId}` : "",
      calendarId ? `Calendar ID: ${calendarId}` : "",
      "",
      `Source command: ${command}`
    ].filter(Boolean).join("\n");
    return {
      providerId: eventId ?? `${title}-${index + 1}`,
      sourceKind: "calendar_event" as const,
      subject: title,
      summary: start ? `${title} starts ${start}` : title,
      action: "Review Feishu/Lark calendar agenda.",
      risk: "low" as Risk,
      group: "updates" as Message["group"],
      tags: ["Feishu", "Lark Calendar"],
      command,
      originalText,
      externalUrl: appLink ?? meetingUrl,
      metadata: compactStringRecord({
        sourceKind: "calendar_event",
        eventId,
        start,
        end,
        calendarId,
        location,
        organizer,
        meetingUrl,
        appLink,
        command
      })
    };
  });
}

async function readLarkMailMessage(): Promise<ConfiguredSyncItem | undefined> {
  return (await readLarkMailMessages())[0];
}

async function readLarkMailMessages(): Promise<ConfiguredSyncItem[]> {
  const cliPath = emailConfigStore.larkCliPath ?? larkConfigStore.cliPath;
  if (!isExecutableOnPath(cliPath)) return [];
  const mailboxArgs = emailConfigStore.larkMailMailbox ? ["--mailbox", emailConfigStore.larkMailMailbox] : [];
  const triageArgs = ["mail", "+triage", ...mailboxArgs, "--format", "json"];
  const command = [cliPath, ...triageArgs].join(" ");
  const triage = await execFileAsync(cliPath, triageArgs, { timeout: 8_000 }).catch((error) => {
    throw new Error(larkCLIErrorMessage(error));
  });
  const triageBody = parseJSONFromMixedOutput(`${triage.stdout}${triage.stderr}`.trim()) as {
    messages?: Array<Record<string, unknown>>;
    items?: Array<Record<string, unknown>>;
    data?: { messages?: Array<Record<string, unknown>>; items?: Array<Record<string, unknown>> };
  };
  const rawMessages = triageBody.messages ?? triageBody.items ?? triageBody.data?.messages ?? triageBody.data?.items ?? [];
  const items: ConfiguredSyncItem[] = [];
  for (const [index, message] of rawMessages.entries()) {
    const messageId = stringField(message, "id") ?? stringField(message, "message_id") ?? stringField(message, "mail_id") ?? stringField(message, "provider_id");
    let detail = message;
    if (messageId) {
      const result = await execFileAsync(cliPath, ["mail", "+message", ...mailboxArgs, "--message-id", messageId, "--format", "json"], { timeout: 8_000 }).catch(() => undefined);
      if (result) {
        const parsed = parseJSONFromMixedOutput(`${result.stdout}${result.stderr}`.trim()) as Record<string, unknown>;
        detail = (parsed.message as Record<string, unknown> | undefined) ?? parsed;
      }
    }
    const subject = stringField(detail, "subject") ?? stringField(message, "subject") ?? "Feishu Mail message";
    const from = stringField(detail, "from") ?? stringField(message, "from") ?? stringField(message, "sender");
    const text = stringField(detail, "text") ?? stringField(detail, "body") ?? stringField(detail, "summary") ?? stringField(message, "summary") ?? subject;
    items.push({
      providerId: messageId ?? subject ?? `lark-mail-message-${index + 1}`,
      sourceKind: "message" as const,
      subject,
      summary: from ? `${from}: ${text}` : text,
      action: "Review Feishu Mail and decide whether it needs a reply.",
      risk: "medium" as Risk,
      group: "confirm" as Message["group"],
      tags: ["Email", "Feishu Mail", "lark-cli"],
      command,
      metadata: compactStringRecord({
        mailMessageId: messageId,
        from,
        mailbox: emailConfigStore.larkMailMailbox,
        source: "lark_mail"
      })
    });
  }
  return items;
}

function larkCLIErrorMessage(error: unknown) {
  if (error && typeof error === "object") {
    const output = cleanLarkCLIOutput(`${stringField(error as Record<string, unknown>, "stdout") ?? ""}${stringField(error as Record<string, unknown>, "stderr") ?? ""}`);
    if (output) return output;
  }
  return error instanceof Error ? cleanLarkCLIOutput(error.message) || "lark-cli command failed" : "lark-cli command failed";
}

function cleanLarkCLIOutput(output: string) {
  const cleaned = String(output || "")
    .replace(/\[lark-cli\]\s+\[WARN\]\s+proxy detected:[^\n]*(?:\n|$)/gi, "")
    .replace(/^Command failed:\s+[^\n]*lark-cli\b[^\n]*(?:\n|$)/i, "")
    .split(/\r?\n/)
    .filter((line) => !/\[WARN\]\s+proxy detected/i.test(line))
    .join("\n")
    .trim();
  const parsedError = parseLarkCLIJSONError(cleaned);
  if (parsedError) return parsedError;
  if (/fetch failed/i.test(cleaned)) {
    return "lark-cli network request failed. Check the configured proxy or set LARK_CLI_NO_PROXY=1 for the local bridge if Feishu/Lark should bypass the proxy.";
  }
  return cleaned;
}

function parseLarkCLIJSONError(output: string) {
  if (!output.includes("{")) return undefined;
  try {
    const parsed = parseJSONFromMixedOutput(output) as Record<string, unknown>;
    const error = parsed.error;
    if (!error || typeof error !== "object") return undefined;
    const errorRecord = error as Record<string, unknown>;
    const type = stringField(errorRecord, "type");
    const message = stringField(errorRecord, "message");
    const hint = stringField(errorRecord, "hint");
    const parts = [type, message].filter(Boolean);
    const summary = parts.length ? parts.join(": ") : undefined;
    return [summary, hint].filter(Boolean).join(" · ") || undefined;
  } catch {
    return undefined;
  }
}

function parseJSONFromMixedOutput(output: string) {
  const trimmed = output.trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    if (start < 0) throw new Error("lark-cli output did not include JSON");
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < trimmed.length; index += 1) {
      const char = trimmed[index];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === '"') {
          inString = false;
        }
        continue;
      }
      if (char === '"') {
        inString = true;
      } else if (char === "{") {
        depth += 1;
      } else if (char === "}") {
        depth -= 1;
        if (depth === 0) return JSON.parse(trimmed.slice(start, index + 1));
      }
    }
    throw new Error("lark-cli output included incomplete JSON");
  }
}

function larkMessageText(message?: Record<string, unknown>) {
  if (!message) return undefined;
  const direct = stringField(message, "text") ?? stringField(message, "content") ?? stringField(message, "body");
  if (!direct) return undefined;
  try {
    const parsed = JSON.parse(direct) as { text?: string; content?: string; title?: string };
    return parsed.text ?? parsed.content ?? parsed.title ?? direct;
  } catch {
    return direct;
  }
}

function larkMessageId(message: Record<string, unknown>) {
  return stringField(message, "id") ?? stringField(message, "message_id") ?? stringField(message, "messageId");
}

function larkChatId(message: Record<string, unknown>) {
  return stringField(message, "chatId") ?? stringField(message, "chat_id") ?? stringField(message, "chatId");
}

function larkSenderName(message: Record<string, unknown>) {
  return stringField(message, "sender_name") ??
    stringField(message, "senderName") ??
    nestedStringField(message, ["sender", "name"]) ??
    nestedStringField(message, ["sender", "display_name"]) ??
    nestedStringField(message, ["sender", "displayName"]) ??
    nestedStringField(message, ["sender", "user", "name"]) ??
    stringField(message, "sender");
}

function larkSenderId(message: Record<string, unknown>) {
  return stringField(message, "sender_id") ??
    stringField(message, "senderId") ??
    nestedStringField(message, ["sender", "id"]) ??
    nestedStringField(message, ["sender", "open_id"]) ??
    nestedStringField(message, ["sender", "openId"]) ??
    nestedStringField(message, ["sender", "user", "open_id"]);
}

async function hydrateLarkSenderNames(messages: Array<Record<string, unknown>>) {
  seedLarkSenderNameCache(messages);
  const missingIds = [...new Set(messages
    .map(larkSenderId)
    .filter((senderId): senderId is string => typeof senderId === "string")
    .filter((senderId) => !larkSenderNameById.has(senderId))
  )].slice(0, 100);
  await hydrateLarkSenderIds(missingIds);
}

async function hydrateLarkSenderIds(senderIds: string[]) {
  const missingIds = [...new Set(senderIds.filter((senderId) => Boolean(senderId) && !larkSenderNameById.has(senderId)))].slice(0, 100);
  if (!missingIds.length || !isExecutableOnPath(larkConfigStore.cliPath)) return;
  const args = larkArgs("contact", "+search-user", "--user-ids", missingIds.join(","), "--format", "json");
  const result = await execFileAsync(larkConfigStore.cliPath, args, { timeout: 6_000 }).catch(() => undefined);
  if (!result) return;
  const body = parseJSONFromMixedOutput(`${result.stdout}${result.stderr}`.trim()) as {
    users?: Array<Record<string, unknown>>;
    data?: { users?: Array<Record<string, unknown>> };
  };
  const users = body.users ?? body.data?.users ?? [];
  for (const user of users) {
    const openId = stringField(user, "open_id") ?? stringField(user, "openId") ?? stringField(user, "id");
    const name = stringField(user, "localized_name") ??
      stringField(user, "name") ??
      stringField(user, "display_name") ??
      stringField(user, "displayName") ??
      stringField(user, "en_name");
    rememberLarkSenderName(openId, name);
  }
}

function rememberLarkSenderName(senderId?: string, senderName?: string) {
  if (!senderId || !senderName) return;
  if (looksLikeLarkIdentifier(senderName)) return;
  larkSenderNameById.set(senderId, senderName);
}

function larkResolvedSenderName(message: Record<string, unknown>) {
  const senderId = larkSenderId(message);
  const senderName = larkSenderName(message);
  rememberLarkSenderName(senderId, senderName);
  return senderName ?? (senderId ? larkSenderNameById.get(senderId) : undefined);
}

function looksLikeLarkIdentifier(value: string) {
  return /^(ou|om|oc|on|cli|user)_/i.test(value) || /^[a-f0-9]{16,}$/i.test(value);
}

function larkSenderType(message: Record<string, unknown>) {
  return stringField(message, "sender_type") ??
    stringField(message, "senderType") ??
    nestedStringField(message, ["sender", "sender_type"]) ??
    nestedStringField(message, ["sender", "type"]) ??
    "unknown";
}

function larkChatType(message: Record<string, unknown>) {
  const type = stringField(message, "chat_type") ??
    stringField(message, "chatType") ??
    nestedStringField(message, ["chat", "type"]) ??
    "unknown";
  if (type === "p2p" || type === "group") return type;
  return type.toLowerCase().includes("p2p") ? "p2p" : type.toLowerCase().includes("group") ? "group" : "unknown";
}

function larkChatName(message: Record<string, unknown>) {
  return stringField(message, "chat_name") ??
    stringField(message, "chatName") ??
    nestedStringField(message, ["chat", "name"]) ??
    nestedStringField(message, ["chat_partner", "name"]) ??
    nestedStringField(message, ["chat_partner", "display_name"]);
}

function larkMessageCreatedAt(message: Record<string, unknown>) {
  return stringField(message, "create_time") ??
    stringField(message, "createdAt") ??
    stringField(message, "created_at") ??
    stringField(message, "timestamp");
}

async function ensureLarkSelfIdentity() {
  if (larkSelfOpenId || !isExecutableOnPath(larkConfigStore.cliPath)) return;
  const args = larkArgs("contact", "+get-user", "--format", "json");
  const result = await execFileAsync(larkConfigStore.cliPath, args, { timeout: 5_000 }).catch(() => undefined);
  if (!result) return;
  const body = parseJSONFromMixedOutput(`${result.stdout}${result.stderr}`.trim()) as Record<string, unknown>;
  larkSelfOpenId = nestedStringField(body, ["data", "user", "open_id"]) ?? nestedStringField(body, ["user", "open_id"]);
  larkSelfUnionId = nestedStringField(body, ["data", "user", "union_id"]) ?? nestedStringField(body, ["user", "union_id"]);
}

function isLarkSelfMessage(message: Record<string, unknown>) {
  const senderId = larkSenderId(message);
  if (!senderId) return false;
  return senderId === larkSelfOpenId || senderId === larkSelfUnionId;
}

function larkLastSelfMessageCursorByChat(messages: Array<Record<string, unknown>>) {
  const boundary = new Map<string, string>();
  for (const message of messages) {
    if (!isLarkSelfMessage(message)) continue;
    const chatId = larkChatId(message);
    const cursor = larkMessageCreatedAt(message) ?? larkMessageId(message);
    if (!chatId || !cursor) continue;
    const current = boundary.get(chatId);
    if (!current || larkCursorCompare(cursor, current) > 0) boundary.set(chatId, cursor);
  }
  return boundary;
}

function larkShouldSkipMessage(message: Record<string, unknown>, replyBoundaryByChat: Map<string, string>) {
  const text = larkMessageText(message) ?? "";
  const chatId = larkChatId(message) ?? "global";
  const cursor = larkMessageCreatedAt(message) ?? larkMessageId(message);
  const senderType = larkSenderType(message);
  if (!text.trim()) return true;
  if (isLarkSystemNotice(text)) return true;
  if (senderType !== "unknown" && senderType !== "user") return true;
  if (isLarkSelfMessage(message)) return true;
  const replyBoundary = replyBoundaryByChat.get(chatId);
  if (cursor && replyBoundary && larkCursorCompare(cursor, replyBoundary) <= 0) return true;
  const processedCursor = larkProcessedCursorByChat.get(chatId);
  if (cursor && processedCursor && larkCursorCompare(cursor, processedCursor) <= 0) return true;
  return false;
}

function isLarkSystemNotice(text: string) {
  return /飞书授权操作通知|authorization|auth login|系统消息|操作通知/i.test(text);
}

function updateLarkProcessedCursor(chatId: string | undefined, cursor: string | undefined) {
  if (!cursor) return;
  const key = chatId ?? "global";
  const current = larkProcessedCursorByChat.get(key);
  if (!current || larkCursorCompare(cursor, current) > 0) {
    larkProcessedCursorByChat.set(key, cursor);
  }
}

function larkCursorCompare(a: string, b: string) {
  const aNumber = Number(a);
  const bNumber = Number(b);
  if (Number.isFinite(aNumber) && Number.isFinite(bNumber)) return aNumber - bNumber;
  const aDate = Date.parse(a);
  const bDate = Date.parse(b);
  if (Number.isFinite(aDate) && Number.isFinite(bDate)) return aDate - bDate;
  return a.localeCompare(b);
}

function nestedStringField(record: Record<string, unknown>, path: string[]) {
  let current: unknown = record;
  for (const part of path) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

type LarkRecentMessage = {
  sender?: string;
  senderId?: string;
  text: string;
  createdAt?: string;
  messageId?: string;
};

async function readRecentLarkMessagesByChat(messages: Array<Record<string, unknown>>) {
  const chatIds = [...new Set(messages.map(larkChatId).filter((value): value is string => Boolean(value)))].slice(0, 5);
  const entries = await Promise.all(chatIds.map(async (chatId) => {
    const recent = await readRecentLarkMessages(chatId).catch(() => []);
    return [chatId, recent] as const;
  }));
  return new Map(entries);
}

async function readRecentLarkMessages(chatId: string): Promise<LarkRecentMessage[]> {
  const args = larkArgs("im", "+chat-messages-list", "--chat-id", chatId, "--page-size", "5", "--sort", "desc", "--format", "json");
  const result = await execFileAsync(larkConfigStore.cliPath, args, { timeout: 5_000 });
  const output = `${result.stdout}${result.stderr}`.trim();
  const body = parseJSONFromMixedOutput(output) as {
    messages?: Array<Record<string, unknown>>;
    items?: Array<Record<string, unknown>>;
    data?: { items?: Array<Record<string, unknown>>; messages?: Array<Record<string, unknown>> };
  };
  const rawMessages = body.messages ?? body.items ?? body.data?.messages ?? body.data?.items ?? [];
  seedLarkSenderNameCache(rawMessages);
  await hydrateLarkSenderNames(rawMessages);
  return rawMessages.flatMap((message) => {
    const text = larkMessageText(message);
    if (!text) return [];
    const senderId = larkSenderId(message);
    return [{
      sender: larkResolvedSenderName(message),
      senderId,
      text,
      createdAt: larkMessageCreatedAt(message),
      messageId: larkMessageId(message)
    }];
  }).reverse();
}

function seedLarkSenderNameCache(messages: Array<Record<string, unknown>>) {
  for (const message of messages) {
    rememberLarkSenderName(larkSenderId(message), larkSenderName(message));
  }
}

function composeLarkOriginalText(input: {
  sender?: string;
  chatId?: string;
  chatName?: string;
  chatType?: string;
  messageId?: string;
  createdAt?: string;
  text: string;
  recentMessages: LarkRecentMessage[];
}) {
  const sourceParts = ["Feishu/Lark"];
  if (input.chatName) sourceParts.push(input.chatName);
  const currentMessage = humanizeLarkMessageText(input.text);
  const header = [
    "# Message",
    input.sender ? `From: ${input.sender}` : "",
    `Source: ${sourceParts.join(" · ")}`,
    input.createdAt ? `When: ${input.createdAt}` : "",
    "",
    "## Current message",
    currentMessage
  ].filter(Boolean);
  const context = input.recentMessages.length ? [
    "",
    "## Recent context",
    ...input.recentMessages.map((message) => {
      const fallbackSender = input.chatType === "p2p" ? "This contact" : "Earlier message";
      const actor = [message.sender || fallbackSender, message.createdAt].filter(Boolean).join(" · ");
      return `- ${actor}: ${humanizeLarkMessageText(message.text)}`;
    })
  ] : [];
  return [...header, ...context].join("\n");
}

function humanizeLarkMessageText(value: string) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/https?:\/\/[^\s)]+/g, (url) => humanizeFeishuUrl(url))
    .slice(0, 700);
}

function humanizeFeishuUrl(url: string) {
  const label = feishuUrlLabel(url);
  return `[${label}](${url})`;
}

function feishuUrlLabel(url: string) {
  try {
    const parsed = new URL(url);
    if (!/feishu\.cn$/i.test(parsed.hostname)) return "Link";
    if (parsed.pathname.includes("/docx/")) return "Feishu doc";
    if (parsed.pathname.includes("/docs/")) return "Feishu doc";
    if (parsed.pathname.includes("/sheets/")) return "Feishu sheet";
    if (parsed.pathname.includes("/base/")) return "Feishu base";
    if (parsed.pathname.includes("/mindnotes/")) return "Feishu mind note";
    if (parsed.pathname.includes("/file/")) return "Feishu file";
    return "Feishu link";
  } catch {
    return "Link";
  }
}

function stringField(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function compactStringRecord(record: Record<string, string | undefined>) {
  return Object.fromEntries(Object.entries(record).filter((entry): entry is [string, string] => Boolean(entry[1])));
}

function larkEventTime(record: Record<string, unknown>, key: string) {
  const value = record[key] ?? record[`${key}_time`];
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const nested = value as Record<string, unknown>;
    return stringField(nested, "dateTime") ??
      stringField(nested, "date_time") ??
      stringField(nested, "datetime") ??
      stringField(nested, "timestamp") ??
      stringField(nested, "time");
  }
  return undefined;
}

async function readEmailFixtureMessage(): Promise<ConfiguredSyncItem | undefined> {
  const imapMessage = await readIMAPMessage();
  if (imapMessage) return imapMessage;
  if (!emailConfigStore.fixtureUrl) return undefined;
  const response = await fetch(emailConfigStore.fixtureUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`Email fixture ${emailConfigStore.fixtureUrl} returned ${response.status}`);
  const body = (await response.json()) as {
    messages?: Array<{ id?: string; from?: string; subject?: string; summary?: string; text?: string; tags?: string[] }>;
  };
  const message = body.messages?.[0];
  if (!message?.subject) return undefined;
  return {
    providerId: message.id ?? message.subject,
    sourceKind: "message" as const,
    subject: message.subject,
    summary: message.summary ?? message.text ?? `Email from ${message.from ?? emailConfigStore.account ?? "configured account"}`,
    action: "Review email and draft a response if needed.",
    risk: "medium" as Risk,
    group: "confirm" as Message["group"],
    tags: message.tags ?? ["Email"]
  };
}

async function readIMAPMessage(): Promise<ConfiguredSyncItem | undefined> {
  if (!emailConfigStore.imapHost || !emailConfigStore.imapPort || !emailConfigStore.imapUser || !emailConfigStore.imapPassword) return undefined;
  const client = await createLineClient({
    host: emailConfigStore.imapHost,
    port: emailConfigStore.imapPort,
    secure: emailConfigStore.imapSecure
  });
  try {
    await client.readUntil(/\* OK/i);
    await client.command(`A1 LOGIN ${quoteIMAP(emailConfigStore.imapUser)} ${quoteIMAP(emailConfigStore.imapPassword)}`, /A1 OK/i);
    await client.command("A2 SELECT INBOX", /A2 OK/i);
    const search = await client.command("A3 UID SEARCH UNSEEN", /A3 OK/i);
    let uid = latestIMAPUid(search);
    if (!uid) {
      const all = await client.command("A4 UID SEARCH ALL", /A4 OK/i);
      uid = latestIMAPUid(all);
    }
    if (!uid) {
      await client.command("A5 LOGOUT", /A5 OK|BYE/i).catch(() => undefined);
      return undefined;
    }
    const fetched = await client.command(`A5 UID FETCH ${uid} RFC822`, /A5 OK/i);
    await client.command("A6 LOGOUT", /A6 OK|BYE/i).catch(() => undefined);
    const message = extractIMAPRFC822(fetched);
    const subject = headerValue(message, "Subject") || "Email message";
    const from = headerValue(message, "From") || emailConfigStore.account;
    const body = message.split(/\r?\n\r?\n/).slice(1).join("\n\n").trim();
    return {
      providerId: `imap-${uid}`,
      sourceKind: "message" as const,
      subject,
      summary: body || `Email from ${from ?? "configured account"}`,
      action: "Review email and draft a response if needed.",
      risk: "medium" as Risk,
      group: "confirm" as Message["group"],
      tags: ["Email", "IMAP"]
    };
  } finally {
    client.close();
  }
}

async function sendSMTPMessage(input: { to: string; subject: string; text: string }) {
  if (!emailConfigStore.smtpHost || !emailConfigStore.smtpPort) throw new Error("SMTP host and port are required");
  const from = emailConfigStore.smtpFrom ?? emailConfigStore.account ?? emailConfigStore.smtpUser ?? "nerva@example.local";
  const client = await createLineClient({
    host: emailConfigStore.smtpHost,
    port: emailConfigStore.smtpPort,
    secure: emailConfigStore.smtpSecure
  });
  try {
    await client.readUntil(/^220/m);
    let ehlo = await client.command("EHLO nerva.local", /^250[\s-]/m);
    if (emailConfigStore.smtpStartTls && !emailConfigStore.smtpSecure) {
      if (!/\bSTARTTLS\b/i.test(ehlo)) throw new Error("SMTP server does not advertise STARTTLS");
      await client.command("STARTTLS", /^220/m);
      await client.startTLS();
      ehlo = await client.command("EHLO nerva.local", /^250[\s-]/m);
    }
    if (emailConfigStore.smtpUser && emailConfigStore.smtpPassword && /\bAUTH\b/i.test(ehlo)) {
      await client.command("AUTH LOGIN", /^334|^235|^250/m).catch(() => undefined);
      await client.command(Buffer.from(emailConfigStore.smtpUser).toString("base64"), /^334|^235/m).catch(() => undefined);
      await client.command(Buffer.from(emailConfigStore.smtpPassword).toString("base64"), /^235|^250/m).catch(() => undefined);
    }
    await client.command(`MAIL FROM:<${from}>`, /^250/m);
    await client.command(`RCPT TO:<${input.to}>`, /^250|^251/m);
    await client.command("DATA", /^354/m);
    const message = [
      `From: ${from}`,
      `To: ${input.to}`,
      `Subject: ${input.subject}`,
      "",
      input.text.replace(/\r?\n\./g, "\n.."),
      "."
    ].join("\r\n");
    await client.command(message, /^250/m);
    await client.command("QUIT", /^221|^250/m).catch(() => undefined);
    return {
      messageId: `smtp-${Date.now()}`,
      from,
      to: input.to
    };
  } finally {
    client.close();
  }
}

async function createLineClient(input: { host: string; port: number; secure?: boolean }) {
  let socket: Socket | TLSSocket = input.secure
    ? tlsConnect({ host: input.host, port: input.port, servername: input.host })
    : new Socket();
  let buffer = "";
  const waiters: Array<{ pattern: RegExp; resolve: (value: string) => void; reject: (error: Error) => void }> = [];
  const check = () => {
    for (let index = 0; index < waiters.length; index += 1) {
      const waiter = waiters[index];
      if (waiter.pattern.test(buffer)) {
        waiters.splice(index, 1);
        waiter.resolve(buffer);
        return;
      }
    }
  };
  const onData = (chunk: Buffer | string) => {
    buffer += String(chunk);
    check();
  };
  const onTimeout = () => {
    const error = new Error(`Connection to ${input.host}:${input.port} timed out`);
    while (waiters.length) waiters.shift()?.reject(error);
    socket.destroy(error);
  };
  const onError = (error: Error) => {
    while (waiters.length) waiters.shift()?.reject(error);
  };
  const attach = () => {
    socket.setEncoding("utf8");
    socket.setTimeout(8_000);
    socket.on("data", onData);
    socket.on("timeout", onTimeout);
    socket.on("error", onError);
  };
  attach();
  if (!input.secure) {
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("error", reject);
      socket.connect(input.port, input.host);
    });
  } else {
    await new Promise<void>((resolve, reject) => {
      socket.once("secureConnect", resolve);
      socket.once("error", reject);
    });
  }
  const readUntil = (pattern: RegExp) =>
    new Promise<string>((resolve, reject) => {
      if (pattern.test(buffer)) {
        resolve(buffer);
        return;
      }
      waiters.push({ pattern, resolve, reject });
    });
  return {
    readUntil,
    async command(command: string, pattern: RegExp) {
      buffer = "";
      socket.write(`${command}\r\n`);
      return readUntil(pattern);
    },
    async startTLS() {
      buffer = "";
      socket.removeListener("data", onData);
      socket.removeListener("timeout", onTimeout);
      socket.removeListener("error", onError);
      socket = tlsConnect({
        socket,
        servername: input.host,
        rejectUnauthorized: !isLocalHost(input.host)
      });
      attach();
      await new Promise<void>((resolve, reject) => {
        socket.once("secureConnect", resolve);
        socket.once("error", reject);
      });
    },
    close() {
      socket.destroy();
    }
  };
}

function isLocalHost(host: string) {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

function quoteIMAP(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function latestIMAPUid(value: string) {
  return value.match(/\* SEARCH[ \t]*([^\r\n]*)/i)?.[1]?.trim().split(/\s+/).filter(Boolean).at(-1);
}

function extractIMAPRFC822(value: string) {
  const literal = value.match(/RFC822 \{\d+\}\r?\n([\s\S]*?)\r?\n\)\r?\n\S+ OK/i)?.[1];
  return literal ?? value;
}

function headerValue(message: string, header: string) {
  return message.match(new RegExp(`^${header}:\\s*(.+)$`, "im"))?.[1]?.trim();
}

function larkArgs(...args: string[]) {
  return larkConfigStore.profile ? ["--profile", larkConfigStore.profile, ...args] : args;
}

function renderLarkCommand(args: string[]) {
  return [larkConfigStore.cliPath || "lark-cli", ...args].join(" ");
}

function renderLarkCommandWithCliPath(cliPath: string, args: string[]) {
  return [cliPath || "lark-cli", ...args].join(" ");
}

function larkIMSyncArgs(options: { pageSize: string }) {
  return larkConfigStore.chatId
    ? larkChatMessagesListArgs({ chatId: larkConfigStore.chatId, pageSize: options.pageSize })
    : larkMessagesSearchArgs(options);
}

function larkMessagesSearchArgs(options: { pageSize: string }) {
  return larkArgs("im", "+messages-search", "--page-size", options.pageSize, "--format", "json");
}

function larkChatMessagesListArgs(options: { chatId: string; pageSize: string }) {
  return larkArgs("im", "+chat-messages-list", "--chat-id", options.chatId, "--page-size", options.pageSize, "--format", "json");
}

function larkCalendarAgendaArgs(options?: { start?: string; end?: string }) {
  const window = defaultLarkCalendarWindow();
  return larkArgs(
    "calendar",
    "+agenda",
    "--start",
    options?.start || window.start,
    "--end",
    options?.end || window.end,
    "--format",
    "json"
  );
}

function larkIMSendDryRunArgs() {
  const targetArgs = larkConfigStore.chatId
    ? ["--chat-id", larkConfigStore.chatId]
    : ["--chat-id", "nerva_dry_run_target"];
  return [
    ...larkIMSendArgs(),
    ...targetArgs,
    "--text",
    "Nerva dry-run capability check",
    "--dry-run"
  ];
}

function larkCalendarCreateDryRunArgs() {
  const window = defaultLarkCalendarWindow();
  return larkArgs(
    "calendar",
    "+create",
    "--summary",
    "Nerva dry-run calendar check",
    "--start",
    window.start,
    "--end",
    window.end,
    "--dry-run"
  );
}

function larkCalendarUpdateDryRunArgs() {
  const window = defaultLarkCalendarWindow();
  return larkArgs(
    "calendar",
    "+update",
    "--event-id",
    "nerva_dry_run_event",
    "--summary",
    "Nerva dry-run calendar update check",
    "--start",
    window.start,
    "--end",
    window.end,
    "--dry-run"
  );
}

function defaultLarkCalendarWindow() {
  const start = new Date();
  const end = new Date(start.getTime() + Math.max(1, DEFAULT_LARK_CALENDAR_WINDOW_DAYS) * 24 * 60 * 60 * 1000);
  return {
    start: start.toISOString(),
    end: end.toISOString()
  };
}

function larkIMSendArgs() {
  return larkArgs("im", "+messages-send", "--as", "user");
}

function larkAuthCheckArgs(scope: string) {
  return larkArgs("auth", "check", "--scope", scope);
}

function larkIMReplyArgs() {
  return larkArgs("im", "+messages-reply", "--as", "user");
}

function firstXMLBlock(xml: string, tag: string) {
  return new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(xml)?.[1];
}

function allXMLBlocks(xml: string, tag: string) {
  return Array.from(xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi"))).map((match) => match[1]);
}

function xmlText(xml: string, tag: string) {
  const value = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(xml)?.[1];
  return value ? decodeXML(stripCDATA(value)).trim() : undefined;
}

function xmlAttr(xml: string, tag: string, attr: string) {
  const value = new RegExp(`<${tag}\\b[^>]*\\s${attr}=["']([^"']+)["'][^>]*\\/?>`, "i").exec(xml)?.[1];
  return value ? decodeXML(value).trim() : undefined;
}

function stripCDATA(value: string) {
  return value.replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "");
}

function stripHTML(value: string) {
  return decodeXML(value.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function cleanFeedText(value: string) {
  return stripHTML(value)
    .replace(/!\[[^\]]*]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .replace(/[*_`~>#]+/g, "")
    .replace(/\s+([,.!?;:，。！？；：])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanFeedSection(value?: string) {
  if (!value) return "";
  return cleanFeedText(value).replace(/前往原文\s*→?/g, "").trim();
}

function htmlLinks(value?: string) {
  if (!value) return [];
  return Array.from(value.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi))
    .map((match) => ({ href: decodeXML(match[1]).trim(), label: cleanFeedText(match[2]).trim() || "source" }))
    .filter((link) => /^https?:\/\//i.test(link.href));
}

function composeFeedOriginalText(input: { title: string; description?: string; content?: string; sourcePageText?: string; sourceUrl: string }) {
  const sections = [`# ${input.title}`];
  const description = cleanFeedSection(input.description);
  const content = cleanFeedSection(input.content);
  const sourcePageText = input.sourcePageText?.trim();
  if (description) sections.push(`## RSS description\n${description}`);
  if (content && content !== description) sections.push(`## RSS content\n${content}`);
  if (sourcePageText && sourcePageText.length > content.length + 120) sections.push(`## Source page text\n${sourcePageText}`);
  const links = [...htmlLinks(input.content), ...htmlLinks(input.description)];
  const uniqueLinks = Array.from(new Map(links.map((link) => [link.href, link])).values());
  sections.push(`## Links\n- [Source page](${input.sourceUrl})${uniqueLinks.map((link) => `\n- [${link.label}](${link.href})`).join("")}`);
  return sections.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function summarizeFeedText(input: { title: string; sourceUrl: string; originalText: string; allowCodex?: boolean }) {
  if (input.allowCodex && rssConfigStore.summaryProvider === "codex_cli") {
    const codexSummary = await summarizeFeedWithCodex(input);
    if (codexSummary) return codexSummary;
    throw new Error("Codex RSS summary returned unusable Markdown");
  }
  return localMarkdownFeedSummary(input);
}

function localMarkdownFeedSummary(input: { title: string; sourceUrl: string; originalText: string }) {
  const cleaned = cleanFeedText(input.originalText
    .replace(/^#\s+.*$/gm, "")
    .replace(/^##\s+.*$/gm, "")
    .replace(/RSS description|RSS content|Source page text|Links/g, ""))
    .trim();
  const first = cleaned.slice(0, 320).replace(/\s+\S*$/, "").trim();
  return [
    "## 核心判断",
    first || input.title,
    "",
    "## 关键点",
    "- 这是来自已配置 RSS 源的阅读项，适合保存后深读。",
    "- Nerva 已保留完整 RSS payload、点评文本和源链接，方便核对上下文。",
    "- Codex CLI 不可用时会回退到本地结构化摘要，不阻塞同步。",
    "",
    "## 建议动作",
    `- [打开源页面继续阅读](${input.sourceUrl})`
  ].join("\n");
}

async function summarizeFeedWithCodex(input: { title: string; sourceUrl: string; originalText: string }) {
  const prompt = [
    "你是 Nerva Inbox 的 RSS triage agent。",
    "请基于下面 RSS 原文生成结构化 Markdown 摘要，只输出 Markdown，不要输出解释过程。",
    "",
    "要求：",
    "- 使用中文。",
    "- 保留足够信息量，不要只写一句话。",
    "- 固定包含这些二级标题：## 核心判断、## 关键点、## 建议动作。",
    "- 关键点使用 3-5 个 bullet。",
    "- 不要编造原文没有的信息。",
    "",
    `标题：${input.title}`,
    `来源：${input.sourceUrl}`,
    "",
    "RSS 原文：",
    input.originalText.slice(0, 8000)
  ].join("\n");
  try {
    const result = await new CodexRuntimeProvider({
      command: rssConfigStore.codexCliPath,
      timeoutMs: Number(process.env.NERVA_CODEX_SUMMARY_TIMEOUT_MS ?? 30_000)
    }).startRun({
      prompt,
      context: {
        purpose: "rss_summary",
        title: input.title,
        sourceUrl: input.sourceUrl
      },
      purpose: "rss_summary"
    });
    const summary = result.output;
    return isUsefulMarkdownSummary(summary) ? summary : undefined;
  } catch {
    return undefined;
  }
}

function isUsefulMarkdownSummary(value?: string) {
  return Boolean(value && /^##\s+/m.test(value) && value.length > 80);
}

async function fetchReadableSourceText(url: string, title: string) {
  if (!/^https?:\/\//i.test(url)) return undefined;
  const html = await fetchPublicText(url, { timeoutMs: 6_000, maxBytes: 1_000_000 });
  const block = firstHTMLBlock(html, "article") || firstHTMLBlock(html, "main") || firstHTMLBlock(html, "body") || html;
  const cleaned = cleanFeedText(block
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " "));
  if (!cleaned || !cleaned.includes(title.slice(0, Math.min(8, title.length)))) return undefined;
  return cleaned.slice(0, 6000);
}

function firstHTMLBlock(html: string, tag: string) {
  return new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(html)?.[1];
}

function decodeXML(value: string) {
  return value
    .replace(/&#(\d+);/g, (_match, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function safeISODate(value?: string) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function stableProviderId(value: string) {
  return createHash("sha1").update(value).digest("hex").slice(0, 12);
}

export async function executeConnectorAction(id: string, override?: ConnectorActionOverride) {
  if (externalWritesBlocked()) return { error: "External writes are disabled in this production release; send manually in the source app", httpStatus: 403 };
  const action = connectorActions[id];
  if (!action) return undefined;
  const payloadOverride = safeConnectorActionPayloadOverride(action, override?.payload);
  if (action.status === "waiting_approval" && Object.keys(payloadOverride).length > 0) {
    action.payload = {
      ...action.payload,
      ...payloadOverride
    };
  }
  const executableAction = {
    ...action,
    payload: {
      ...action.payload,
      ...payloadOverride
    }
  };
  const approvalRequired = actionRequiresApproval(executableAction);
  const approved = approvals.find((entry) => entry.actionId === id && entry.status === "approved");
  if (approvalRequired && (action.status === "ready" || action.status === "executed") &&
      (!approved?.payloadHash || approved.payloadHash !== actionPayloadHash(executableAction))) {
    return { error: "Approval does not match the action payload; request a new approval", httpStatus: 409 };
  }
  if (action.status === "executed") {
    if (actionPayloadHash(action) !== actionPayloadHash(executableAction)) {
      return { error: "An executed action cannot be changed or replayed", httpStatus: 409 };
    }
    return { id: action.id, status: action.status, providerResultId: action.providerResultId, deduped: true };
  }
  const executionPlan = {
    provider: executableAction.provider,
    risk: executableAction.risk,
    approvalRequired,
    policyDecision: approvalRequired ? "requires_approval" : "auto_execute_after_audit"
  };
  const providerOperation = providerOperationFor(executableAction);
  const account = connectors.find((connector) => connector.id === executableAction.provider);
  if (account?.status === "coming_soon") {
    if (executableAction.status !== "ready" && executableAction.status !== "executed") {
      const approval = approvalRequired ? ensureConnectorActionApproval(executableAction) : undefined;
      const blockedAudit: Activity = {
        id: `audit-action-${id}-coming-soon-approval-${Date.now()}`,
        action: "external_write_blocked",
        risk: executableAction.risk,
        detail: `Blocked ${executableAction.provider} connector action ${id}: approval required before local desktop fallback${approval ? ` (${approval.id})` : ""}`,
        approval: "pending",
        when: "now"
      };
      auditLog.unshift(blockedAudit);
      return {
        error: "Connector is coming soon",
        status: executableAction.status,
        ...(approval ? { approval } : {}),
        executionPlan,
        providerOperation,
        workerOutput: {
          ...(approval ? { approval } : {}),
          auditLog: blockedAudit
        },
        httpStatus: 409
      };
    }
    const localFallback = localAutomationFallbackFor(executableAction, "provider_api_paused");
    const blockedAudit: Activity = {
      id: `audit-action-${id}-coming-soon-${Date.now()}`,
      action: "external_write_blocked",
      risk: executableAction.risk,
      detail: localFallback
        ? `Blocked ${executableAction.provider} provider API action ${id}: connector is coming soon; local desktop fallback available (${localFallback.kind})`
        : `Blocked ${executableAction.provider} connector action ${id}: connector is coming soon`,
      approval: "none",
      when: "now",
      actionId: id,
      ...(localFallback ? { localFallback } : {})
    };
    auditLog.unshift(blockedAudit);
    return {
      error: "Connector is coming soon",
      status: "coming_soon",
      ...(localFallback ? { localFallback } : {}),
      executionPlan: {
        ...executionPlan,
        policyDecision: localFallback ? "local_desktop_fallback_available" : "connector_disabled"
      },
      providerOperation,
      workerOutput: {
        ...(localFallback ? { localFallback } : {}),
        auditLog: blockedAudit
      },
      httpStatus: 409
    };
  }
  const idempotencyKey = externalActionIdempotencyKey(executableAction);
  const existingExecution = externalActionExecutions.get(idempotencyKey);
  if (existingExecution) {
    const handledInboxItemId = actionPayloadOptionalString(executableAction, "inboxItemId");
    if (handledInboxItemId) {
      handleInboxItemAfterExternalAction(handledInboxItemId, {
        action: "sent",
        provider: executableAction.provider,
        providerResultId: existingExecution.providerResultId,
        actionId: executableAction.id,
        externalActionId: executableAction.id,
        via: "deduped external action"
      });
    }
    const auditReplay: Activity = {
      id: `audit-action-${id}-deduped-${Date.now()}`,
      action: "external_write_deduped",
      risk: executableAction.risk,
      detail: `Deduped repeated ${executableAction.provider} connector action ${id}: existing result ${existingExecution.providerResultId}`,
      approval: approvalRequired ? "pending" : "auto",
      when: "now"
    };
    auditLog.unshift(auditReplay);
    return {
      id: executableAction.id,
      provider: executableAction.provider,
      status: "executed",
      providerResultId: existingExecution.providerResultId,
      idempotencyKey,
      executionPlan,
      providerOperation,
      workerOutput: {
        deduped: true,
        providerResultId: existingExecution.providerResultId,
        executedAt: existingExecution.executedAt,
        auditLog: auditReplay
      }
    };
  }
  if (executableAction.status !== "ready" && executableAction.status !== "executed") {
    const approval = approvalRequired ? ensureConnectorActionApproval(executableAction) : undefined;
    const blockedAudit: Activity = {
      id: `audit-action-${id}-blocked-${Date.now()}`,
      action: "external_write_blocked",
      risk: executableAction.risk,
      detail: `Blocked ${executableAction.provider} connector action ${id}: approval required before provider write${approval ? ` (${approval.id})` : ""}`,
      approval: "pending",
      when: "now"
    };
    auditLog.unshift(blockedAudit);
    return {
      error: "Connector action is not executable",
      status: executableAction.status,
      ...(approval ? { approval } : {}),
      executionPlan,
      providerOperation,
      workerOutput: {
        ...(approval ? { approval } : {}),
        auditLog: blockedAudit
      },
      httpStatus: 409
    };
  }
  const auditBefore: Activity = {
    id: `audit-action-${id}-before-${Date.now()}`,
    action: "external_write_requested",
    risk: executableAction.risk,
    detail: `Policy approved ${executableAction.provider} connector action ${id} before provider write`,
    approval: approvalRequired ? "pending" : "auto",
    when: "now"
  };
  auditLog.unshift(auditBefore);
  let providerWrite: Awaited<ReturnType<typeof executeProviderWrite>>;
  try {
    providerWrite = await executeProviderWrite(executableAction);
  } catch (error) {
    const providerError = providerWriteErrorMessage(error);
    const authAction = larkAuthActionForProviderError(executableAction, providerError);
    const localFallback = localAutomationFallbackFor(executableAction, providerError);
    const auditAfter: Activity = {
      id: `audit-action-${id}-failed-${Date.now()}`,
      action: "external_write_failed",
      risk: executableAction.risk,
      detail: failedConnectorActionAuditDetail(executableAction, id, providerError, authAction, localFallback),
      approval: approvalRequired ? "pending" : "auto",
      when: "now",
      actionId: id,
      ...(localFallback ? { localFallback } : {})
    };
    auditLog.unshift(auditAfter);
    return {
      id: executableAction.id,
      provider: executableAction.provider,
      status: "failed",
      error: providerError,
      ...(authAction ? { authAction } : {}),
      ...(localFallback ? { localFallback } : {}),
      executionPlan,
      providerOperation,
      workerOutput: {
        providerError,
        ...(localFallback ? { localFallback } : {}),
        auditBefore,
        auditAfter
      },
      httpStatus: 502
    };
  }
  action.status = "executed";
  action.providerResultId = providerWrite.providerResultId ?? `${executableAction.provider}_result_${id}`;
  externalActionExecutions.set(idempotencyKey, {
    providerResultId: action.providerResultId,
    executedAt: new Date().toISOString(),
    actionId: executableAction.id
  });
  const handledInboxItemId = actionPayloadOptionalString(executableAction, "inboxItemId");
  if (handledInboxItemId) {
    handleInboxItemAfterExternalAction(handledInboxItemId, {
      action: "sent",
      provider: executableAction.provider,
      providerResultId: action.providerResultId,
      actionId: action.id,
      externalActionId: action.id,
      via: "external action"
    });
  }
  const auditAfter: Activity = {
    id: `audit-action-${id}-after-${Date.now()}`,
    action: "external_write",
    risk: executableAction.risk,
    detail: `Executed ${executableAction.provider} connector action ${id}`,
    approval: approvalRequired ? "pending" : "auto",
    when: "now"
  };
  auditLog.unshift(auditAfter);
  return {
    id: action.id,
    provider: executableAction.provider,
    status: action.status,
    providerResultId: action.providerResultId,
    idempotencyKey,
    executionPlan,
    providerOperation,
    workerOutput: {
      providerResultId: action.providerResultId,
      providerWrite,
      auditBefore,
      auditAfter
    }
  };
}

export async function startLocalAutomationRun(input: { fallback?: LocalAutomationFallback; queueOnly?: boolean; prepareOnly?: boolean; targetCheckRunId?: string; reviewConfirmed?: boolean }) {
  if (externalWritesBlocked()) return { error: "Local desktop automation is disabled in this production release", httpStatus: 403 };
  const fallback = input.fallback;
  if (!isLocalAutomationFallback(fallback)) {
    return {
      error: "Invalid local automation fallback",
      status: "failed",
      httpStatus: 400
    };
  }
  const prepareOnly = input.prepareOnly === true;
  const runIdempotencyKey = fallback.idempotencyKey
    ? prepareOnly ? `${fallback.idempotencyKey}:prepare` : fallback.idempotencyKey
    : undefined;
  if (runIdempotencyKey) {
    const existingExecution = !prepareOnly ? externalActionExecutions.get(runIdempotencyKey) : undefined;
    if (existingExecution) {
      const inboxItemId = typeof fallback.target?.inboxItemId === "string"
        ? fallback.target.inboxItemId
        : undefined;
      if (inboxItemId) {
        handleInboxItemAfterExternalAction(inboxItemId, {
          action: "local_automation_completed",
          provider: fallback.provider,
          providerResultId: existingExecution.providerResultId,
          actionId: existingExecution.actionId || fallback.actionId,
          externalActionId: existingExecution.actionId || fallback.actionId,
          via: "local_automation"
        });
      }
      return {
        id: `local-rpa-deduped-${Date.now()}`,
        status: "completed",
        providerResultId: existingExecution.providerResultId,
        fallback,
        workerOutput: {
          deduped: true,
          executedAt: existingExecution.executedAt
        }
      };
    }
    const existingRun = localAutomationRuns.find((item) =>
      item.idempotencyKey === runIdempotencyKey &&
      item.status !== "failed"
    );
    if (existingRun) {
      return {
        id: existingRun.id,
        status: existingRun.status,
        providerResultId: existingRun.providerResultId,
        prepareOnly: existingRun.prepareOnly,
        fallback: existingRun.fallback,
        bridgeRequired: existingRun.status !== "completed" && existingRun.status !== "prepared",
        message: existingRun.status === "completed" || existingRun.status === "prepared"
          ? "Local automation run already finished."
          : "Local automation run is already queued or running."
      };
    }
  }
  if (!prepareOnly) {
    if (input.reviewConfirmed !== true) {
      return {
        error: "Local automation desktop sends require explicit review confirmation.",
        status: "failed",
        httpStatus: 409
      };
    }
    const targetCheckError = localAutomationTargetCheckError(fallback, input.targetCheckRunId);
    if (targetCheckError) {
      return {
        error: targetCheckError,
        status: "failed",
        httpStatus: 409
      };
    }
  }
  const run: LocalAutomationRun = {
    id: `local-rpa-${Date.now()}-${randomBytes(3).toString("hex")}`,
    status: "requires_local_bridge",
    fallback,
    prepareOnly,
    actionId: fallback.actionId,
    idempotencyKey: runIdempotencyKey,
    createdAt: new Date().toISOString()
  };
  localAutomationRuns.unshift(run);
  auditLog.unshift({
    id: `audit-${run.id}-requested`,
    action: "local_automation_requested",
    risk: fallback.provider === "wechat" ? "medium" : "low",
    detail: `${fallback.label} requested for ${fallback.target.displayName || fallback.provider}`,
    approval: "auto",
    when: "now",
    referenceId: run.id
  });

  const command = process.env.NERVA_LOCAL_RPA_COMMAND;
  if (input.queueOnly) {
    run.status = "queued_for_bridge";
    return {
      id: run.id,
      status: run.status,
      fallback,
      prepareOnly,
      bridgeRequired: true,
      message: prepareOnly ? "Local automation target check queued for the local bridge." : "Local automation run queued for the local bridge.",
      httpStatus: 202
    };
  }
  if (!command) {
    return {
      id: run.id,
      status: run.status,
      fallback,
      prepareOnly,
      bridgeRequired: true,
      message: "Local bridge automation executor is not configured. Set NERVA_LOCAL_RPA_COMMAND or connect the desktop bridge to execute this fallback.",
      httpStatus: 202
    };
  }

  run.status = "running";
  try {
    const output = await runLocalAutomationCommand(command, fallback, prepareOnly);
    const result = parseLocalAutomationCommandResult(output);
    if (prepareOnly) {
      if (result.status !== "prepared") {
        throw new Error(result.error || `Local automation target check did not prepare: ${result.status || "unknown"}`);
      }
      const evidenceError = localAutomationPreparationEvidenceError(fallback, result);
      if (evidenceError) {
        throw new Error(evidenceError);
      }
      run.status = "prepared";
      run.completedAt = new Date().toISOString();
      run.workerOutput = result;
      const workerEvidence = localAutomationWorkerEvidence(result);
      auditLog.unshift({
        id: `audit-${run.id}-prepared`,
        action: "local_automation_prepared",
        risk: fallback.provider === "wechat" ? "medium" : "low",
        detail: `${fallback.label} target prepared for ${fallback.target.displayName || fallback.provider}${workerEvidence}`,
        approval: "auto",
        when: "now",
        referenceId: run.id,
        workerOutput: result
      });
      return {
        id: run.id,
        status: run.status,
        fallback,
        prepareOnly: true,
        workerOutput: result
      };
    }
    if (result.status !== "completed") {
      throw new Error(result.error || `Local automation command did not complete: ${result.status || "unknown"}`);
    }
    const providerResultId = result.providerResultId || result.messageId;
    if (!providerResultId) {
      throw new Error("Local automation command completed without providerResultId or messageId");
    }
    const evidenceError = localAutomationCompletionEvidenceError(fallback, providerResultId, result);
    if (evidenceError) {
      throw new Error(evidenceError);
    }
    run.status = "completed";
    run.completedAt = new Date().toISOString();
    run.providerResultId = providerResultId;
    run.workerOutput = result;
    markConnectorActionCompletedFromLocalAutomation(run, providerResultId);
    const workerEvidence = localAutomationWorkerEvidence(result);
    auditLog.unshift({
      id: `audit-${run.id}-completed`,
      action: "local_automation_completed",
      risk: fallback.provider === "wechat" ? "medium" : "low",
      detail: `${fallback.label} completed for ${fallback.target.displayName || fallback.provider}${workerEvidence}`,
      approval: "auto",
      when: "now",
      referenceId: run.id,
      workerOutput: result
    });
    return {
      id: run.id,
      status: run.status,
      providerResultId: run.providerResultId,
      fallback,
      workerOutput: result
    };
  } catch (error) {
    run.status = "failed";
    run.completedAt = new Date().toISOString();
    run.error = error instanceof Error ? error.message : "Local automation command failed";
    auditLog.unshift({
      id: `audit-${run.id}-failed`,
      action: "local_automation_failed",
      risk: fallback.provider === "wechat" ? "medium" : "low",
      detail: `${fallback.label} failed for ${fallback.target.displayName || fallback.provider}: ${run.error}`,
      approval: "auto",
      when: "now",
      referenceId: run.id
    });
    return {
      id: run.id,
      status: run.status,
      error: run.error,
      fallback,
      httpStatus: 502
    };
  }
}

function isLocalAutomationFallback(value: unknown): value is LocalAutomationFallback {
  if (!value || typeof value !== "object") return false;
  const fallback = value as LocalAutomationFallback;
  return (
    (fallback.kind === "lark_desktop_send" || fallback.kind === "wechat_desktop_send") &&
    (fallback.provider === "lark" || fallback.provider === "wechat") &&
    typeof fallback.label === "string" &&
    typeof fallback.reason === "string" &&
    typeof fallback.payload?.text === "string" &&
    fallback.payload.text.trim().length > 0
  );
}

function localAutomationTargetCheckError(fallback: LocalAutomationFallback, targetCheckRunId: unknown) {
  const id = typeof targetCheckRunId === "string" ? targetCheckRunId.trim() : "";
  if (!id) return "Local automation send requires a completed target-check run before queuing a desktop send.";
  const targetCheckRun = localAutomationRuns.find((item) => item.id === id);
  if (!targetCheckRun) return "Local automation target-check run was not found. Check the target in the local app before sending.";
  if (!targetCheckRun.prepareOnly) return "Local automation target-check evidence must come from a prepare-only run.";
  if (targetCheckRun.status !== "prepared") return "Local automation target-check run is not prepared yet. Wait for target confirmation before sending.";
  if (targetCheckRun.fallback.provider !== fallback.provider || targetCheckRun.fallback.kind !== fallback.kind) {
    return "Local automation target-check run does not match this connector fallback.";
  }
  const checkedTarget = targetCheckRun.workerOutput as LocalAutomationCommandResult | undefined;
  const targetError = checkedTarget
    ? localAutomationTargetEvidenceError(fallback, checkedTarget)
    : "Local automation target-check run is missing target evidence.";
  if (targetError) return targetError;
  return undefined;
}

function runLocalAutomationCommand(command: string, fallback: LocalAutomationFallback, prepareOnly = false) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(/* turbopackIgnore: true */ command, prepareOnly ? ["--prepare-only"] : [], {
      shell: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        NERVA_LOCAL_AUTOMATION_KIND: fallback.kind,
        NERVA_LOCAL_AUTOMATION_PROVIDER: fallback.provider
      }
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Local automation command timed out"));
    }, 60_000);
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim() || stderr.trim());
      else reject(new Error((stderr || stdout || `Local automation command exited ${code}`).trim()));
    });
    child.stdin.end(JSON.stringify(fallback));
  });
}

type LocalAutomationCommandResult = {
  status?: string;
  providerResultId?: string;
  messageId?: string;
  error?: string;
  stage?: string;
  targetName?: string;
  screenshotPath?: string;
  visibleTextConfirmation?: string;
  targetVisibleTextConfirmation?: string;
  usedCoordinateSearch?: string;
};

function parseLocalAutomationCommandResult(output: string): LocalAutomationCommandResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    throw new Error("Local automation command must return JSON");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Local automation command returned invalid JSON");
  }
  return parsed as LocalAutomationCommandResult;
}

function localAutomationCompletionEvidenceError(
  fallback: LocalAutomationFallback,
  providerResultId: string,
  workerOutput: unknown
) {
  if (!workerOutput || typeof workerOutput !== "object") {
    return "Local bridge completed without worker evidence";
  }
  const output = workerOutput as LocalAutomationCommandResult;
  if (output.status !== "completed") {
    return `Local bridge worker evidence is not completed: ${output.status || "missing status"}`;
  }
  const outputProviderResultId = output.providerResultId || output.messageId;
  if (!outputProviderResultId) {
    return "Local bridge worker evidence is missing providerResultId";
  }
  if (outputProviderResultId !== providerResultId) {
    return "Local bridge worker evidence providerResultId does not match completion result";
  }
  if (!output.stage || !/^sent_/.test(output.stage)) {
    return "Local bridge worker evidence is missing a sent confirmation stage";
  }
  const targetError = localAutomationTargetEvidenceError(fallback, output);
  if (targetError) {
    return targetError;
  }
  if (!output.screenshotPath) {
    return "Local bridge worker evidence is missing screenshotPath";
  }
  if (
    (fallback.kind === "wechat_desktop_send" || fallback.kind === "lark_desktop_send") &&
    (output.stage !== "sent_visible_ocr" || output.visibleTextConfirmation !== "ocr")
  ) {
    return `${fallback.provider === "wechat" ? "WeChat" : "Feishu/Lark"} desktop sends require OCR visible confirmation evidence`;
  }
  return "";
}

function localAutomationPreparationEvidenceError(fallback: LocalAutomationFallback, workerOutput: unknown) {
  if (!workerOutput || typeof workerOutput !== "object") {
    return "Local bridge prepared target without worker evidence";
  }
  const output = workerOutput as LocalAutomationCommandResult;
  if (output.status !== "prepared") {
    return `Local bridge target-check evidence is not prepared: ${output.status || "missing status"}`;
  }
  if (output.stage !== "target_prepared") {
    return "Local bridge target-check evidence is missing target_prepared stage";
  }
  const targetError = localAutomationTargetEvidenceError(fallback, output);
  if (targetError) {
    return targetError;
  }
  if (!output.screenshotPath) {
    return "Local bridge target-check evidence is missing screenshotPath";
  }
  if (fallback.kind === "wechat_desktop_send" && output.targetVisibleTextConfirmation !== "ocr") {
    return "WeChat target-check evidence requires OCR confirmation of the visible target name";
  }
  return "";
}

function localAutomationTargetEvidenceError(fallback: LocalAutomationFallback, output: LocalAutomationCommandResult) {
  const expectedTargetName = typeof fallback.target?.displayName === "string" ? fallback.target.displayName.trim() : "";
  if (!expectedTargetName) {
    return "Local bridge worker evidence cannot be checked without a human-readable target name";
  }
  const actualTargetName = typeof output.targetName === "string" ? output.targetName.trim() : "";
  if (!actualTargetName) {
    return "Local bridge worker evidence is missing targetName";
  }
  if (normalizeLocalAutomationTargetName(actualTargetName) !== normalizeLocalAutomationTargetName(expectedTargetName)) {
    return `Local bridge worker targetName mismatch: expected ${expectedTargetName}, got ${actualTargetName}`;
  }
  return "";
}

function normalizeLocalAutomationTargetName(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

export function getLocalAutomationRun(id: string) {
  return localAutomationRuns.find((item) => item.id === id);
}

export function listLocalAutomationRuns(input: { status?: string | null; limit?: number } = {}) {
  const limit = Math.min(Math.max(input.limit || 20, 1), 100);
  const status = input.status?.trim();
  const runs = status
    ? localAutomationRuns.filter((item) => item.status === status)
    : localAutomationRuns;
  const summary = localAutomationQueueSummary();
  return {
    runs: runs.slice(0, limit),
    ...summary
  };
}

export function nextLocalAutomationRunForBridge(input: { allowSend?: boolean; runId?: string } = {}) {
  if (externalWritesBlocked()) return undefined;
  recordLocalAutomationWorkerHeartbeat({ event: "poll" });
  const run = localAutomationRuns.find((item) =>
    (item.status === "queued_for_bridge" || item.status === "requires_local_bridge") &&
    (!input.runId || item.id === input.runId) &&
    (input.allowSend !== false || item.prepareOnly === true)
  );
  if (!run) return undefined;
  run.status = "running";
  localAutomationWorkerState.lastRunId = run.id;
  auditLog.unshift({
    id: `audit-${run.id}-claimed`,
    action: "local_automation_claimed",
    risk: run.fallback.provider === "wechat" ? "medium" : "low",
    detail: `${run.fallback.label} claimed by local bridge for ${run.fallback.target.displayName || run.fallback.provider}`,
    approval: "auto",
    when: "now",
    referenceId: run.id
  });
  return run;
}

export function recordLocalAutomationWorkerHeartbeat(input: { event?: string; runId?: string; executor?: string; preflight?: LocalAutomationPreflight } = {}) {
  const now = new Date().toISOString();
  const staleAfterMs = Number(process.env.NERVA_LOCAL_BRIDGE_STALE_AFTER_MS ?? 10_000);
  localAutomationWorkerState.lastSeenAt = now;
  if (input.event === "poll") localAutomationWorkerState.lastPollAt = now;
  if (input.runId) localAutomationWorkerState.lastRunId = input.runId;
  if (input.executor) localAutomationWorkerState.executor = input.executor;
  if (input.preflight && typeof input.preflight === "object") localAutomationWorkerState.preflight = input.preflight;
  return {
    status: "ok",
    worker: {
      online: true,
      executor: localAutomationWorkerState.executor,
      allowSend: localAutomationWorkerState.preflight?.allowSend,
      lastSeenAt: now,
      lastPollAt: localAutomationWorkerState.lastPollAt,
      lastRunId: localAutomationWorkerState.lastRunId,
      staleAfterMs
    },
    queue: localAutomationQueueSummary()
  };
}

export function completeLocalAutomationRunFromBridge(
  id: string,
  input: { status?: "prepared" | "completed" | "failed"; providerResultId?: string; error?: string; workerOutput?: unknown }
) {
  if (externalWritesBlocked()) return undefined;
  const run = localAutomationRuns.find((item) => item.id === id);
  if (!run) return undefined;
  if (run.status === "prepared" || run.status === "completed" || run.status === "failed") return run;
  const providerResultId = input.providerResultId;
  const evidenceError = input.status === "completed" && providerResultId
    ? localAutomationCompletionEvidenceError(run.fallback, providerResultId, input.workerOutput)
    : "";
  const preparationError = input.status === "prepared" && run.prepareOnly
    ? localAutomationPreparationEvidenceError(run.fallback, input.workerOutput)
    : "";
  run.status = input.status === "completed" && providerResultId && !evidenceError
    ? "completed"
    : input.status === "prepared" && run.prepareOnly && !preparationError
      ? "prepared"
      : "failed";
  run.completedAt = new Date().toISOString();
  run.providerResultId = run.status === "completed" ? providerResultId : undefined;
  run.error = run.status === "failed"
    ? input.error || evidenceError || preparationError || (input.status === "completed" ? "Local bridge completed without providerResultId" : input.status === "prepared" ? "Local bridge prepared target without valid evidence" : "Local bridge did not report completion")
    : undefined;
  run.workerOutput = input.workerOutput;
  if (run.status === "completed" && providerResultId) {
    markConnectorActionCompletedFromLocalAutomation(run, providerResultId);
  }
  const workerEvidence = localAutomationWorkerEvidence(input.workerOutput);
  auditLog.unshift({
    id: `audit-${run.id}-${run.status}`,
    action: run.status === "completed" ? "local_automation_completed" : run.status === "prepared" ? "local_automation_prepared" : "local_automation_failed",
    risk: run.fallback.provider === "wechat" ? "medium" : "low",
    detail: run.status === "completed"
      ? `${run.fallback.label} completed by local bridge for ${run.fallback.target.displayName || run.fallback.provider}${workerEvidence}`
      : run.status === "prepared"
        ? `${run.fallback.label} target prepared by local bridge for ${run.fallback.target.displayName || run.fallback.provider}${workerEvidence}`
      : `${run.fallback.label} failed in local bridge for ${run.fallback.target.displayName || run.fallback.provider}: ${run.error || "unknown error"}${workerEvidence}`,
    approval: "auto",
    when: "now",
    referenceId: run.id,
    workerOutput: input.workerOutput
  });
  return run;
}

function localAutomationWorkerEvidence(workerOutput: unknown) {
  if (!workerOutput || typeof workerOutput !== "object") return "";
  const output = workerOutput as Record<string, unknown>;
  const stage = typeof output.stage === "string" ? output.stage : undefined;
  const screenshotPath = typeof output.screenshotPath === "string" ? output.screenshotPath : undefined;
  const providerResultId = typeof output.providerResultId === "string" ? output.providerResultId : undefined;
  const evidence = [
    stage ? `stage=${stage}` : "",
    providerResultId ? `providerResultId=${providerResultId}` : "",
    screenshotPath ? `screenshot=${screenshotPath}` : ""
  ].filter(Boolean).join(" · ");
  return evidence ? ` · ${evidence}` : "";
}

function markConnectorActionCompletedFromLocalAutomation(run: LocalAutomationRun, providerResultId: string) {
  if (run.idempotencyKey) {
    externalActionExecutions.set(run.idempotencyKey, {
      providerResultId,
      executedAt: new Date().toISOString(),
      actionId: run.actionId
    });
  }
  if (run.actionId && connectorActions[run.actionId]) {
    connectorActions[run.actionId].status = "executed";
    connectorActions[run.actionId].providerResultId = providerResultId;
  }
  const inboxItemId = typeof run.fallback.target?.inboxItemId === "string"
    ? run.fallback.target.inboxItemId
    : undefined;
  if (inboxItemId) {
    handleInboxItemAfterExternalAction(inboxItemId, {
      action: "local_automation_completed",
      provider: run.fallback.provider,
      providerResultId,
      actionId: run.actionId,
      externalActionId: run.actionId,
      via: "local_automation"
    });
  }
}

function ensureConnectorActionApproval(action: ConnectorAction) {
  const payloadHash = actionPayloadHash(action);
  // Supersede stale decisions instead of silently approving changed contents.
  for (const item of approvals.filter((entry) => entry.actionId === action.id && entry.status === "pending")) {
    if (item.payloadHash !== payloadHash) item.status = "rejected";
  }
  const existing = approvals.find((item) => item.actionId === action.id && item.status === "pending" && item.payloadHash === payloadHash);
  if (existing) return existing;
  const approval: Approval = {
    id: `approval-${action.id}-${Date.now()}`,
    kind: "external_action",
    status: "pending",
    description: connectorActionApprovalDescription(action),
    actionId: action.id,
    payloadHash,
    createdAt: new Date().toISOString()
  };
  approvals.unshift(approval);
  auditLog.unshift({
    id: `audit-${approval.id}-created-${Date.now()}`,
    action: "approval_created",
    risk: action.risk,
    detail: approval.description,
    approval: "pending",
    when: "now",
    referenceId: approval.id
  });
  return approval;
}

function actionPayloadHash(action: ConnectorAction) {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) :
    value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value;
  return createHash("sha256").update(JSON.stringify(canonical({ provider: action.provider, risk: action.risk, payload: action.payload }))).digest("hex");
}

function connectorActionApprovalDescription(action: ConnectorAction) {
  if (action.provider === "lark" && actionPayloadString(action, "operation") === "calendar_update") {
    return `Approve Feishu/Lark Calendar update for ${actionPayloadString(action, "eventId")}`;
  }
  if (action.provider === "lark" && actionPayloadString(action, "operation") === "calendar_create") {
    return `Approve Feishu/Lark Calendar event creation: ${actionPayloadString(action, "summary")}`;
  }
  return `Approve ${action.provider} connector action ${action.id}`;
}

function failedConnectorActionAuditDetail(
  action: ConnectorAction,
  id: string,
  providerError: string,
  authAction?: ReturnType<typeof larkAuthActionForProviderError>,
  localFallback?: LocalAutomationFallback
) {
  const base = `Failed ${action.provider} connector action ${id}: ${providerError}`;
  const repair = [
    authAction ? `Feishu authorization required: ${authAction.endpoint} (${authAction.scopeKind})` : "",
    localFallback ? `Local automation fallback available: ${localFallback.kind}` : ""
  ].filter(Boolean).join(" · ");
  return repair ? `${base} · ${repair}` : base;
}

function localAutomationFallbackFor(action: ConnectorAction, providerError?: string): LocalAutomationFallback | undefined {
  const text = providerError ?? "";
  const payloadText = actionPayloadString(action, "text");
  if (action.provider === "lark" && payloadText && isLarkLocalAutomationSendError(action, text)) {
    const chatType = actionPayloadOptionalString(action, "chatType");
    const displayName =
      actionPayloadOptionalString(action, "sender") ??
      actionPayloadOptionalString(action, "chatName") ??
      (chatType === "p2p" ? "this external contact" : "this Feishu/Lark chat");
    return {
      kind: "lark_desktop_send",
      provider: "lark",
      actionId: action.id,
      idempotencyKey: externalActionIdempotencyKey(action),
      reason: "Feishu OpenAPI blocks this target, but the local Feishu client can still send through the signed-in user session.",
      label: "Send with local Feishu app",
      bridgeRequired: true,
      skill: "local_desktop_messaging",
      target: {
        chatId: larkActionChatId(action),
        userId: actionPayloadOptionalString(action, "senderId"),
        chatType,
        displayName,
        inboxItemId: actionPayloadOptionalString(action, "inboxItemId")
      },
      payload: {
        text: payloadText
      },
      instructions: [
        "Open the local Feishu/Lark desktop client.",
        `Find ${displayName}.`,
        "Paste the approved Nerva draft into the composer.",
        "Send once, then report the visible message state back to Nerva."
      ]
    };
  }
  if (action.provider === "wechat" && actionPayloadString(action, "text")) {
    return {
      kind: "wechat_desktop_send",
      provider: "wechat",
      actionId: action.id,
      idempotencyKey: externalActionIdempotencyKey(action),
      reason: "WeChat provider sending is intentionally paused; local UI automation can use the signed-in desktop client once configured.",
      label: "Send with local WeChat app",
      bridgeRequired: true,
      skill: "local_desktop_messaging",
      target: {
        chatId: actionPayloadOptionalString(action, "conversationId"),
        displayName: actionPayloadOptionalString(action, "conversationName") ?? "this WeChat conversation",
        inboxItemId: actionPayloadOptionalString(action, "inboxItemId")
      },
      payload: {
        text: actionPayloadString(action, "text")
      },
      instructions: [
        "Open the local WeChat desktop client.",
        "Find the target conversation.",
        "Paste the approved Nerva draft into the composer.",
        "Send once, then report the visible message state back to Nerva."
      ]
    };
  }
  return undefined;
}

function isLarkLocalAutomationSendError(action: ConnectorAction, providerError: string) {
  const isImSend = action.provider === "lark" && !["calendar_create", "calendar_update"].includes(actionPayloadString(action, "operation"));
  if (!isImSend) return false;
  return /cross-tenant|cross tenant|230038|OpenAPI forbids|230027|tenant\/contact policy|Permission denied/i.test(providerError);
}

function larkAuthActionForProviderError(action: ConnectorAction, providerError: string) {
  const operation = actionPayloadString(action, "operation");
  const isCalendarWrite = action.provider === "lark" && (operation === "calendar_create" || operation === "calendar_update");
  const missingCalendarWriteScope = isLarkCalendarWriteScopeError(providerError);
  if (isCalendarWrite && missingCalendarWriteScope) {
    return larkAuthAction("calendar_write");
  }
  const isImSend = action.provider === "lark" && operation !== "calendar_create" && operation !== "calendar_update";
  if (/cross-tenant|cross tenant|230038|OpenAPI forbids|230027|tenant\/contact policy/i.test(providerError)) return undefined;
  const missingImSendScope = /missing_scope|im:message(?::send|\.send_as_user)|im[._:-]?send|permission/i.test(providerError);
  if (!isImSend || !missingImSendScope) return undefined;
  return larkAuthAction("im_send");
}

function larkAuthActionForSyncError(provider: Connector, options: ConnectorSyncOptions | undefined, providerError: string | undefined) {
  if (provider !== "lark") return undefined;
  if (options?.kind === "calendar" && isLarkCalendarReadScopeError(providerError)) return larkAuthAction("calendar_read");
  if ((options?.kind ?? "default") !== "calendar" && isLarkImReadScopeError(providerError)) return larkAuthAction("im_read");
  return undefined;
}

function larkAuthAction(scopeKind: LarkAuthScopeKind): ConnectorAuthAction {
  return {
    provider: "lark" as const,
    label: "Authorize in Feishu",
    endpoint: "/api/connectors/lark/auth",
    method: "POST" as const,
    scopeKind,
    body: {
      scopeKind
    }
  };
}

function providerWriteErrorMessage(error: unknown) {
  const output = typeof error === "object" && error
    ? `${"stdout" in error ? String((error as { stdout?: unknown }).stdout ?? "") : ""}${"stderr" in error ? String((error as { stderr?: unknown }).stderr ?? "") : ""}`.trim()
    : "";
  const text = output || (error instanceof Error ? error.message : "provider write failed");
  return larkUserFacingErrorMessage(text) || "provider write failed";
}

function larkUserFacingErrorMessage(text: string) {
  const parsedProviderError = parseProviderErrorText(text);
  const cleaned = parsedProviderError || text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("[lark-cli] [WARN]"))
    .join("\n")
    .replace(/"_notice"\s*:\s*\{[\s\S]*$/m, "")
    .trim();
  if (/restricted by your organization'?s security policy|permissions are restricted/i.test(cleaned)) {
    return "Feishu blocked this authorization because the requested permission is restricted by your organization's security policy. Ask the Feishu workspace admin to allow this lark-cli scope, or keep this item as a draft/read-only action.";
  }
  if (/230038|cross tenant p2p chat operate forbid/i.test(cleaned)) {
    return "Feishu OpenAPI forbids sending to this external cross-tenant direct message. You can send manually in the Feishu client, or Nerva needs a local UI automation fallback for this contact.";
  }
  if (/230027|permission denied/i.test(cleaned)) {
    return "Feishu denied this send through OpenAPI. The token has the user-send scope, but this chat may be blocked by tenant/contact policy; try a same-tenant chat or use the Feishu client for this external contact.";
  }
  if (/authorization failed/i.test(cleaned)) {
    return "Feishu authorization failed. Reopen the authorization flow and approve the requested scope, or ask the workspace admin to allow it.";
  }
  if (/missing[_\s-]?scope/i.test(cleaned)) {
    return cleaned.slice(0, 1200);
  }
  if (/permission/i.test(cleaned)) {
    return "Feishu permission is missing for this action. Authorize the requested scope in Feishu, then retry.";
  }
  return cleaned.slice(0, 1200);
}

function parseProviderErrorText(text: string) {
  const jsonStart = text.indexOf("{");
  if (jsonStart < 0) return undefined;
  try {
    const parsed = JSON.parse(text.slice(jsonStart)) as {
      error?: { type?: unknown; message?: unknown; hint?: unknown };
    };
    const type = typeof parsed.error?.type === "string" ? parsed.error.type : undefined;
    const message = typeof parsed.error?.message === "string" ? parsed.error.message : undefined;
    const hint = typeof parsed.error?.hint === "string" ? parsed.error.hint : undefined;
    if (!type && !message) return undefined;
    return [type && message ? `${type}: ${message}` : type || message, hint].filter(Boolean).join("\n").slice(0, 1200);
  } catch {
    return undefined;
  }
}

function safeConnectorActionPayloadOverride(action: ConnectorAction, payload?: Record<string, string>) {
  if (!payload) return {};
  if (
    action.provider === "lark" &&
    action.status === "waiting_approval" &&
    actionPayloadString(action, "operation") === "calendar_update"
  ) {
    return pickStringFields(payload, ["eventId", "summary", "start", "end", "description", "addAttendeeIds", "removeAttendeeIds"]);
  }
  if (action.provider === "wechat" && (action.status === "ready" || action.status === "executed")) {
    return pickStringFields(payload, ["conversationId", "conversationName", "text", "inboxItemId"]);
  }
  if (action.risk !== "low" || (action.status !== "ready" && action.status !== "executed")) return {};
  if (action.provider === "email") {
    return pickStringFields(payload, ["to", "subject", "text"]);
  }
  if (action.provider === "lark") {
    return pickStringFields(payload, ["chatId", "messageId", "senderId", "sender", "chatName", "chatType", "replyMode", "text", "inboxItemId"]);
  }
  return {};
}

function pickStringFields(input: Record<string, string>, keys: string[]) {
  return Object.fromEntries(keys.flatMap((key) => {
    const value = input[key];
    return typeof value === "string" && value ? [[key, value]] : [];
  }));
}

function externalActionIdempotencyKey(action: ConnectorAction) {
  const stablePayload = stableExternalActionPayload(action.payload);
  return createHash("sha1")
    .update(JSON.stringify({
      id: action.id,
      provider: action.provider,
      payload: stablePayload
    }))
    .digest("hex");
}

function stableExternalActionPayload(payload: ConnectorAction["payload"]): Record<string, unknown> {
  const entries = Object.entries(payload)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => [
      key,
      typeof value === "object" && value && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)))
        : value
    ] as const)
    .sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries);
}

async function executeProviderWrite(action: ConnectorAction) {
  switch (action.provider) {
    case "lark": {
      if (actionPayloadString(action, "operation") === "calendar_create") {
        const result = await execFileAsync(larkConfigStore.cliPath, [
          ...larkArgs("calendar", "+create"),
          "--summary",
          actionPayloadString(action, "summary"),
          "--start",
          actionPayloadString(action, "start"),
          "--end",
          actionPayloadString(action, "end"),
          ...(actionPayloadOptionalString(action, "description") ? ["--description", actionPayloadString(action, "description")] : []),
          ...(actionPayloadOptionalString(action, "attendeeIds") ? ["--attendee-ids", actionPayloadString(action, "attendeeIds")] : []),
          "--format",
          "json"
        ], { timeout: 8_000 });
        return {
          providerResultId: parseJSONField(`${result.stdout}${result.stderr}`, "eventId") ?? parseJSONField(`${result.stdout}${result.stderr}`, "event_id") ?? `lark_calendar_${Date.now()}`,
          stdout: result.stdout.trim()
        };
      }
      if (actionPayloadString(action, "operation") === "calendar_update") {
        const result = await execFileAsync(larkConfigStore.cliPath, [
          ...larkArgs("calendar", "+update"),
          "--event-id",
          actionPayloadString(action, "eventId"),
          ...(actionPayloadOptionalString(action, "summary") ? ["--summary", actionPayloadString(action, "summary")] : []),
          ...(actionPayloadOptionalString(action, "start") ? ["--start", actionPayloadString(action, "start")] : []),
          ...(actionPayloadOptionalString(action, "end") ? ["--end", actionPayloadString(action, "end")] : []),
          ...(actionPayloadOptionalString(action, "description") ? ["--description", actionPayloadString(action, "description")] : []),
          ...(actionPayloadOptionalString(action, "addAttendeeIds") ? ["--add-attendee-ids", actionPayloadString(action, "addAttendeeIds")] : []),
          ...(actionPayloadOptionalString(action, "removeAttendeeIds") ? ["--remove-attendee-ids", actionPayloadString(action, "removeAttendeeIds")] : []),
          "--format",
          "json"
        ], { timeout: 8_000 });
        return {
          providerResultId: parseJSONField(`${result.stdout}${result.stderr}`, "eventId") ?? parseJSONField(`${result.stdout}${result.stderr}`, "event_id") ?? `lark_calendar_update_${Date.now()}`,
          stdout: result.stdout.trim()
        };
      }
      const messageId = actionPayloadOptionalString(action, "messageId");
      const sendAsThreadReply = typeof messageId === "string" && messageId.length > 0;
      const idempotencyKey = externalActionIdempotencyKey(action);
      const directUserId = !sendAsThreadReply && actionPayloadOptionalString(action, "chatType") === "p2p"
        ? actionPayloadOptionalString(action, "senderId")
        : undefined;
      const result = await execFileAsync(larkConfigStore.cliPath, [
        ...(sendAsThreadReply ? larkIMReplyArgs() : larkIMSendArgs()),
        ...(sendAsThreadReply
          ? ["--message-id", messageId]
          : directUserId
            ? ["--user-id", directUserId]
            : ["--chat-id", larkActionChatId(action)]),
        "--text",
        actionPayloadString(action, "text"),
        "--idempotency-key",
        idempotencyKey
      ], { timeout: 8_000 });
      return {
        providerResultId:
          parseJSONField(`${result.stdout}${result.stderr}`, "messageId") ??
          parseJSONField(`${result.stdout}${result.stderr}`, "message_id") ??
          `lark_cli_${Date.now()}`,
        stdout: result.stdout.trim()
      };
    }
    case "email": {
      const smtpResult = await sendSMTPMessage({
        to: actionPayloadString(action, "to"),
        subject: actionPayloadString(action, "subject"),
        text: actionPayloadString(action, "text")
      });
      return {
        providerResultId: smtpResult.messageId,
        smtp: smtpResult
      };
    }
    default:
      return {
        providerResultId: `${action.provider}_result_${action.id}`
      };
  }
}

function larkActionChatId(action: ConnectorAction) {
  const target = action.payload.target;
  const targetChatId = typeof target === "object" && target ? target.chatId : undefined;
  return actionPayloadOptionalString(action, "chatId") ?? targetChatId ?? larkConfigStore.chatId ?? "";
}

function actionPayloadString(action: ConnectorAction, key: string) {
  return actionPayloadOptionalString(action, key) ?? "";
}

function actionPayloadOptionalString(action: ConnectorAction, key: string) {
  const value = action.payload[key];
  return typeof value === "string" && value ? value : undefined;
}

function parseJSONField(output: string, field: string) {
  try {
    const parsed = JSON.parse(output.trim()) as Record<string, unknown>;
    const value = parsed[field];
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

const codexRuntimeProvider = new CodexRuntimeProvider();

function agentErrorMessage(error: unknown) {
  if (typeof error === "object" && error) {
    const stdout = "stdout" in error ? String((error as { stdout?: unknown }).stdout ?? "") : "";
    const stderr = "stderr" in error ? String((error as { stderr?: unknown }).stderr ?? "") : "";
    const output = `${stdout}${stderr}`.trim();
    if (output) return output.slice(0, 1200);
  }
  return error instanceof Error ? error.message : "Codex CLI execution failed";
}

export async function startAgentRun(input: { prompt: string; context?: Record<string, unknown> }) {
  const createdAt = new Date().toISOString();
  const run: AgentRun = {
    id: crypto.randomUUID(),
    status: "running",
    prompt: input.prompt,
    context: input.context ?? {},
    bridgeId: "local-bridge",
    createdAt
  };
  agentRuns.unshift(run);
  try {
    const result = await codexRuntimeProvider.startRun({
      prompt: input.prompt,
      context: input.context,
      purpose: typeof input.context?.purpose === "string" ? input.context.purpose : undefined
    });
    const output = result.output;
    if (!output) throw new Error("Codex CLI returned empty output");
    run.status = "completed";
    run.runtime = result.runtime;
    run.output = output;
    run.traceRef = result.traceRef?.uri;
  } catch (error) {
    run.status = "failed";
    run.runtime = "codex_cli";
    run.output = "";
    run.error = agentErrorMessage(error);
  }
  run.completedAt = new Date().toISOString();
  auditLog.unshift({
    id: `audit-${run.id}`,
    action: "agent_run",
    risk: "low",
    detail: `${run.status === "completed" ? "Completed" : "Failed"} Agent run via ${run.runtime}: ${run.prompt}`,
    approval: "none",
    when: "now",
    runtimeRunId: run.id,
    referenceId: run.id,
    ref: run.id
  });
  return run;
}

export function getAgentRun(id: string) {
  return agentRuns.find((run) => run.id === id);
}

export function approve(id: string, approved: boolean) {
  const approval = approvals.find((item) => item.id === id);
  if (!approval) return undefined;
  if (approval.status !== "pending") return approval;
  if (approved && approval.actionId) {
    const action = connectorActions[approval.actionId];
    if (!action || !approval.payloadHash || approval.payloadHash !== actionPayloadHash(action)) return undefined;
  }
  approval.status = approved ? "approved" : "rejected";
  approval.decidedBy = "owner";
  approval.decidedAt = new Date().toISOString();
  if (approval.actionId && approved) {
    const action = connectorActions[approval.actionId];
    if (action && action.status === "waiting_approval") {
      action.status = "ready";
    }
  }
  auditLog.unshift({
    id: `audit-${id}-${approval.status}-${Date.now()}`,
    action: approval.status,
    risk: "medium",
    detail: `${approval.description}: ${approval.status}`,
    approval: approval.status === "approved" ? "auto" : "none",
    when: "now"
  });
  return approval;
}

export function listActivity() {
  return auditLog;
}

export function getMemory() {
  return memory;
}

export async function patchMemory(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    addRules?: MemoryState["rules"];
    removeRuleIds?: string[];
  };
  if (body.removeRuleIds?.length) {
    memory.rules = memory.rules.filter((rule) => !body.removeRuleIds?.includes(rule.id));
  }
  if (body.addRules?.length) {
    memory.rules.unshift(...body.addRules);
  }
  return memory;
}

export function pairBridge(input: { pairingCode?: string; deviceName?: string }) {
  if (!input.pairingCode || !input.deviceName) {
    return undefined;
  }
  const expectedPairingCode = process.env.NERVA_BRIDGE_PAIRING_CODE;
  if (!secretMatches(input.pairingCode, expectedPairingCode)) {
    return undefined;
  }
  const deviceToken = `device_${crypto.randomUUID().replaceAll("-", "")}`;
  bridgeDeviceTokens.add(deviceToken);
  return {
    bridgeId: crypto.randomUUID(),
    deviceToken,
    deviceName: input.deviceName
  };
}

export function verifyBridgeRequest(request: Request) {
  const configuredToken = process.env.NERVA_BRIDGE_TOKEN;
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return false;
  if (secretMatches(token, configuredToken)) return true;
  return bridgeDeviceTokens.has(token);
}

export function getBridgeStatus() {
  const localAutomation = localAutomationCapability();
  const codexConfigured = Boolean(process.env.NERVA_CODEX_CLI_PATH) && (!PRODUCTION ||
    Boolean(process.env.NERVA_CODEX_RUNTIME_HOME && process.env.NERVA_CODEX_WORKDIR));
  return {
    bridgeId: "local-bridge",
    status: localAutomation.worker.online ? "online" : "offline",
    transport: "local-process",
    capabilities: {
      codexCli: {
        configured: codexConfigured,
        command: DEFAULT_CODEX_CLI_PATH
      },
      localAutomation
    }
  };
}

export function verifyInboundEmailSignature(signature?: string | null) {
  const expected = process.env.NERVA_EMAIL_INBOUND_SECRET || (PRODUCTION ? undefined : "dev-inbound-secret");
  return secretMatches(signature, expected);
}

export async function json(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  markPostgresDirty();
  try { await flushPostgresStateNow(); }
  catch { return Response.json({ error: "Durable state unavailable; restart required" }, { status: 503, headers }); }
  return Response.json(data, { ...init, headers });
}

export function notFound(message = "Not found") {
  return json({ error: message }, { status: 404 });
}
