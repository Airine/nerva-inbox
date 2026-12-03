CREATE TABLE connector_accounts (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('wechat', 'lark', 'rss', 'email')),
  status TEXT NOT NULL CHECK (status IN ('connected', 'pending', 'error')),
  display_name TEXT,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  encrypted_token BYTEA,
  encrypted_config JSONB,
  sync_cursor TEXT,
  last_sync_status TEXT CHECK (last_sync_status IN ('idle', 'running', 'succeeded', 'failed')),
  last_error TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE connector_runs (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  connector_account_id UUID NOT NULL REFERENCES connector_accounts(id),
  provider TEXT NOT NULL CHECK (provider IN ('wechat', 'lark', 'rss', 'email')),
  status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
  cursor_before TEXT,
  cursor_after TEXT,
  item_count INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE source_items (
  id UUID PRIMARY KEY,
  connector_account_id UUID NOT NULL REFERENCES connector_accounts(id),
  provider_id TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (connector_account_id, provider_id)
);

CREATE TABLE message_threads (
  id UUID PRIMARY KEY,
  source_item_id UUID NOT NULL REFERENCES source_items(id),
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE inbox_items (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  source_item_id UUID NOT NULL REFERENCES source_items(id),
  group_key TEXT NOT NULL CHECK (group_key IN ('decide', 'confirm', 'handled', 'updates', 'later', 'noise')),
  risk TEXT NOT NULL CHECK (risk IN ('low', 'medium', 'high')),
  subject TEXT NOT NULL,
  summary TEXT NOT NULL,
  needs_decision BOOLEAN NOT NULL DEFAULT false,
  needs_draft BOOLEAN NOT NULL DEFAULT false,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE nerva_tasks (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  inbox_item_id UUID REFERENCES inbox_items(id),
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('todo', 'in_progress', 'waiting', 'done')),
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
  next_step TEXT,
  due_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_runs (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  bridge_id UUID,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  prompt TEXT NOT NULL,
  context JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_run_steps (
  id UUID PRIMARY KEY,
  agent_run_id UUID NOT NULL REFERENCES agent_runs(id),
  event_kind TEXT NOT NULL,
  body JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE drafts (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  inbox_item_id UUID REFERENCES inbox_items(id),
  connector_account_id UUID REFERENCES connector_accounts(id),
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('drafted', 'approved', 'sent', 'discarded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE approvals (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('draft', 'external_action')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  description TEXT NOT NULL,
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE external_actions (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  connector_account_id UUID NOT NULL REFERENCES connector_accounts(id),
  approval_id UUID REFERENCES approvals(id),
  kind TEXT NOT NULL,
  risk TEXT NOT NULL CHECK (risk IN ('low', 'medium', 'high')),
  status TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  provider_result_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  executed_at TIMESTAMPTZ
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  action TEXT NOT NULL,
  risk TEXT NOT NULL CHECK (risk IN ('low', 'medium', 'high')),
  detail TEXT NOT NULL,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE memory_rules (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE policy_rules (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  trigger TEXT NOT NULL,
  outcome TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_inbox_items_owner_group ON inbox_items(owner_id, group_key, archived_at);
CREATE INDEX idx_tasks_owner_status ON nerva_tasks(owner_id, status);
CREATE INDEX idx_audit_logs_owner_created ON audit_logs(owner_id, created_at DESC);
CREATE INDEX idx_agent_run_steps_run_created ON agent_run_steps(agent_run_id, created_at);
CREATE INDEX idx_connector_runs_account_started ON connector_runs(connector_account_id, started_at DESC);
