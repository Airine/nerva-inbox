package nerva

import "strings"

type ConnectorCapability struct {
	ReadOnly                  bool
	CanSendMessage            bool
	CanCreateCalendarEvent    bool
	CanUpdateCalendarEvent    bool
	RequiresApprovalForWrites bool
}

func ConnectorCapabilities(connector Connector) ConnectorCapability {
	switch connector {
	case ConnectorEmail:
		return ConnectorCapability{CanSendMessage: true}
	case ConnectorWechat:
		return ConnectorCapability{CanSendMessage: true, RequiresApprovalForWrites: true}
	case ConnectorLark:
		return ConnectorCapability{CanSendMessage: true, CanCreateCalendarEvent: true, CanUpdateCalendarEvent: true}
	case ConnectorRSS:
		return ConnectorCapability{ReadOnly: true}
	default:
		return ConnectorCapability{ReadOnly: true}
	}
}

type ConnectorNormalizer struct{}

func NewConnectorNormalizer() *ConnectorNormalizer {
	return &ConnectorNormalizer{}
}

func (n *ConnectorNormalizer) Normalize(envelope SourceEnvelope) InboxItem {
	item := InboxItem{
		Source: SourceTrace{
			Connector:  envelope.Connector,
			AccountID:  envelope.AccountID,
			ProviderID: envelope.SourceID,
			ReceivedAt: envelope.ReceivedAt,
		},
		Group:   InboxGroupUpdates,
		Risk:    RiskLow,
		Subject: envelope.Subject,
		Summary: envelope.Body,
		Topics:  envelope.Topics,
	}

	switch envelope.Connector {
	case ConnectorRSS:
		item.Group = InboxGroupLater
	case ConnectorEmail, ConnectorWechat, ConnectorLark:
		n.classifyMessage(&item, envelope)
	default:
		item.Group = InboxGroupNoise
	}
	return item
}

func (n *ConnectorNormalizer) classifyMessage(item *InboxItem, envelope SourceEnvelope) {
	text := strings.ToLower(envelope.Subject + " " + envelope.Body + " " + strings.Join(envelope.Topics, " "))
	if containsAny(text, []string{"term sheet", "valuation", "prod", "rollback", "ship", "legal"}) ||
		envelope.From.Tier == ContactTierVIP ||
		envelope.From.Relationship == "investor" {
		item.Group = InboxGroupDecide
		item.Risk = RiskHigh
		item.NeedsDecision = true
		return
	}
	if containsAny(text, []string{"equity", "start date", "question", "intro", "reply"}) {
		item.Group = InboxGroupConfirm
		item.Risk = RiskMedium
		item.NeedsDraft = true
		return
	}
	item.Group = InboxGroupHandled
	item.Risk = RiskLow
}
