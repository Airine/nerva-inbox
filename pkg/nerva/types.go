package nerva

import "time"

type Connector string

const (
	ConnectorEmail  Connector = "email"
	ConnectorWechat Connector = "wechat"
	ConnectorLark   Connector = "lark"
	ConnectorRSS    Connector = "rss"
)

type ContactTier string

const (
	ContactTierNormal   ContactTier = "normal"
	ContactTierPriority ContactTier = "priority"
	ContactTierVIP      ContactTier = "vip"
)

type Contact struct {
	Name         string
	Tier         ContactTier
	Relationship string
}

type Risk string

const (
	RiskLow    Risk = "low"
	RiskMedium Risk = "medium"
	RiskHigh   Risk = "high"
)

type ExternalActionKind string

const (
	ExternalActionSendMessage         ExternalActionKind = "send_message"
	ExternalActionCreateCalendarEvent ExternalActionKind = "create_calendar_event"
	ExternalActionUpdateCalendarEvent ExternalActionKind = "update_calendar_event"
)

type AuditAction string

const (
	AuditActionPolicyDecision         AuditAction = "policy_decision"
	AuditActionExternalWriteRequested AuditAction = "external_write_requested"
	AuditActionExternalWriteBlocked   AuditAction = "external_write_blocked"
	AuditActionExternalWrite          AuditAction = "external_write"
	AuditActionConnectorSync          AuditAction = "connector_sync"
)

type InboxGroup string

const (
	InboxGroupDecide  InboxGroup = "decide"
	InboxGroupConfirm InboxGroup = "confirm"
	InboxGroupHandled InboxGroup = "handled"
	InboxGroupUpdates InboxGroup = "updates"
	InboxGroupLater   InboxGroup = "later"
	InboxGroupNoise   InboxGroup = "noise"
)

type SourceEnvelope struct {
	Connector  Connector
	AccountID  string
	SourceID   string
	From       Contact
	Subject    string
	Body       string
	ReceivedAt time.Time
	Topics     []string
}

type SourceTrace struct {
	Connector  Connector
	AccountID  string
	ProviderID string
	ReceivedAt time.Time
}

type InboxItem struct {
	Source        SourceTrace
	Group         InboxGroup
	Risk          Risk
	NeedsDraft    bool
	NeedsDecision bool
	Subject       string
	Summary       string
	Topics        []string
}
