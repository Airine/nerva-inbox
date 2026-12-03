import type { LucideIcon } from "lucide-react";

export type View = "inbox" | "tasks" | "calendar" | "service" | "memory" | "activity";
export type Risk = "low" | "medium" | "high";
export type InboxGroup = "decide" | "confirm" | "handled" | "updates" | "later" | "noise";
export type Connector = "wechat" | "lark" | "rss" | "email";
export type DecisionItemStatus = "needs_decision" | "waiting_confirmation" | "handled" | "archived" | "later" | "muted";
export type DecisionItemGroup = "direct" | "group" | "calendar" | "email" | "feed" | "system";
export type ActionLedgerAction =
  | "ignored"
  | "read"
  | "drafted"
  | "sent"
  | "archived"
  | "converted_to_task"
  | "delegated"
  | "synced"
  | "failed"
  | "local_automation_completed";

export type Person = {
  name: string;
  role: string;
  initials: string;
  color: string;
};

export type SourceSignal = {
  id: string;
  ownerId: string;
  provider: Connector;
  sourceKind: string;
  providerItemId: string;
  threadKey?: string;
  sender?: Person | null;
  sentAt?: string;
  receivedAt: string;
  plainText: string;
  links?: Array<{ label: string; url: string }>;
  attachments?: Array<{ label: string; ref: string; contentType?: string }>;
  rawRef?: string;
};

export type DecisionItem = {
  id: string;
  sourceSignalId?: string;
  ownerId: string;
  status: DecisionItemStatus;
  group: DecisionItemGroup;
  priority: Risk;
  risk: Risk;
  subject: string;
  summary: string;
  reasoning?: string;
  suggestedActions: string[];
  contextRefs?: string[];
  lastHandledAt?: string;
  handledBy?: "user" | "agent" | "connector" | "runtime";
};

export type ActionLedgerEntry = {
  id: string;
  ownerId: string;
  decisionItemId: string;
  action: ActionLedgerAction;
  actor: "user" | "agent" | "connector" | "runtime";
  detail: string;
  runtimeRunId?: string;
  externalActionId?: string;
  providerResultId?: string;
  createdAt: string;
};

export type RuntimeRun = {
  id: string;
  runtime: "codex_cli" | "lark_cli" | "desktop_automation";
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  purpose?: string;
  output?: string;
  error?: string;
  traceRef?: string;
  createdAt: string;
  completedAt?: string;
};

export type Message = {
  id: string;
  group: InboxGroup;
  status?: DecisionItemStatus;
  source: Connector;
  from: Person | null;
  subject: string;
  summary: string;
  action: string;
  risk: Risk;
  when: string;
  tags: string[];
  externalUrl?: string;
  originalText?: string;
  connectorContext?: Record<string, string>;
  sourceSignalId?: string;
  contextRefs?: string[];
  runtimeRunId?: string;
  handledAt?: string;
  handledBy?: "user" | "agent" | "connector" | "runtime";
  needsDraft?: boolean;
  needsDecision?: boolean;
  snoozedUntil?: string;
};

export type Task = {
  id: string;
  title: string;
  status: "todo" | "in_progress" | "waiting" | "done";
  priority: Risk;
  source: Connector;
  next: string;
  due: string;
  sourceInboxItemId?: string;
};

export type ConnectorAccount = {
  id: Connector;
  label: string;
  status: "connected" | "pending" | "error" | "coming_soon";
  scopes: string[];
};

export type Activity = {
  id: string;
  action: string;
  risk: Risk;
  detail: string;
  approval: "auto" | "pending" | "none";
  when: string;
  ref?: string;
  referenceId?: string;
  decisionItemId?: string;
  runtimeRunId?: string;
  externalActionId?: string;
  providerResultId?: string;
  actionId?: string;
  workerOutput?: unknown;
  localFallback?: {
    kind: "lark_desktop_send" | "wechat_desktop_send";
    provider: "lark" | "wechat";
    actionId?: string;
    idempotencyKey?: string;
    reason: string;
    label: string;
    bridgeRequired: true;
    skill: "local_desktop_messaging";
    target: Record<string, string | undefined>;
    payload: { text: string };
    instructions: string[];
  };
};

export type NavItem = {
  id: View;
  label: string;
  icon: LucideIcon;
};
