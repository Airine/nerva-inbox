package nerva

import "strings"

type ExternalActionIntent struct {
	Connector      Connector
	ConnectorID    string
	Kind           ExternalActionKind
	Recipient      Contact
	Summary        string
	Topics         []string
	ScheduleImpact bool
	Ambiguous      bool
}

type PolicyRules struct {
	SensitiveRelationships map[string]string
	SensitiveTopics        map[string]string
}

type PolicyDecision struct {
	Risk                Risk
	RequiresApproval    bool
	AutoExecutable      bool
	Reasons             []string
	RequiredAuditEvents []AuditAction
}

type PolicyEngine struct {
	rules PolicyRules
}

func DefaultPolicyRules() PolicyRules {
	return PolicyRules{
		SensitiveRelationships: map[string]string{
			"investor": "investor",
			"press":    "press",
			"legal":    "legal",
		},
		SensitiveTopics: map[string]string{
			"fundraise":    "investor",
			"valuation":    "investor",
			"legal":        "legal",
			"compensation": "compensation",
			"equity":       "compensation",
			"financial":    "financial",
			"payment":      "financial",
		},
	}
}

func NewPolicyEngine(rules PolicyRules) *PolicyEngine {
	return &PolicyEngine{rules: rules}
}

func (e *PolicyEngine) Evaluate(action ExternalActionIntent) PolicyDecision {
	decision := PolicyDecision{
		Risk:                RiskLow,
		RequiredAuditEvents: []AuditAction{AuditActionPolicyDecision},
	}

	if isWrite(action.Kind) {
		decision.RequiredAuditEvents = append(decision.RequiredAuditEvents, AuditActionExternalWrite)
	}
	if !connectorAllows(action.Connector, action.Kind) {
		decision.Risk = RiskHigh
		decision.RequiresApproval = true
		decision.Reasons = append(decision.Reasons, "connector_read_only")
		return decision
	}
	if isWrite(action.Kind) && ConnectorCapabilities(action.Connector).RequiresApprovalForWrites {
		decision.Risk = RiskMedium
		decision.RequiresApproval = true
		decision.Reasons = append(decision.Reasons, "connector_requires_approval")
		return decision
	}

	relationship := strings.ToLower(action.Recipient.Relationship)
	if reason, ok := e.rules.SensitiveRelationships[relationship]; ok {
		decision.Reasons = append(decision.Reasons, reason)
	}
	if action.Recipient.Tier == ContactTierVIP {
		decision.Reasons = append(decision.Reasons, "vip")
	}
	if action.ScheduleImpact {
		decision.Reasons = append(decision.Reasons, "schedule")
	}
	if action.Ambiguous {
		decision.Reasons = append(decision.Reasons, "ambiguous")
	}
	for _, topic := range action.Topics {
		if reason, ok := e.rules.SensitiveTopics[strings.ToLower(topic)]; ok {
			decision.Reasons = appendReason(decision.Reasons, reason)
		}
	}
	if containsAny(strings.ToLower(action.Summary), []string{"valuation", "term sheet", "payment", "legal", "equity", "compensation"}) {
		decision.Reasons = appendReason(decision.Reasons, "sensitive_content")
	}

	if len(decision.Reasons) > 0 {
		decision.Risk = RiskMedium
		decision.RequiresApproval = true
		if hasReason(decision.Reasons, "investor") || hasReason(decision.Reasons, "legal") || hasReason(decision.Reasons, "financial") {
			decision.Risk = RiskHigh
		}
		return decision
	}

	decision.AutoExecutable = isWrite(action.Kind)
	return decision
}

func connectorAllows(connector Connector, kind ExternalActionKind) bool {
	capability := ConnectorCapabilities(connector)
	switch kind {
	case ExternalActionSendMessage:
		return capability.CanSendMessage
	case ExternalActionCreateCalendarEvent:
		return capability.CanCreateCalendarEvent
	case ExternalActionUpdateCalendarEvent:
		return capability.CanUpdateCalendarEvent
	default:
		return false
	}
}

func isWrite(kind ExternalActionKind) bool {
	return kind == ExternalActionSendMessage || kind == ExternalActionCreateCalendarEvent || kind == ExternalActionUpdateCalendarEvent
}

func appendReason(reasons []string, reason string) []string {
	if hasReason(reasons, reason) {
		return reasons
	}
	return append(reasons, reason)
}

func hasReason(reasons []string, reason string) bool {
	for _, existing := range reasons {
		if existing == reason {
			return true
		}
	}
	return false
}

func containsAny(value string, needles []string) bool {
	for _, needle := range needles {
		if strings.Contains(value, needle) {
			return true
		}
	}
	return false
}
