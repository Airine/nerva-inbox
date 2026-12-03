package nerva

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPolicyRequiresApprovalForSensitiveOrAmbiguousActions(t *testing.T) {
	engine := NewPolicyEngine(DefaultPolicyRules())

	cases := []struct {
		name   string
		action ExternalActionIntent
		reason string
	}{
		{
			name: "investor",
			action: ExternalActionIntent{
				Connector:   ConnectorEmail,
				Kind:        ExternalActionSendMessage,
				Recipient:   Contact{Name: "Ana", Tier: ContactTierVIP, Relationship: "investor"},
				Summary:     "reply about valuation",
				Topics:      []string{"fundraise"},
				ConnectorID: "email-primary",
			},
			reason: "investor",
		},
		{
			name: "press",
			action: ExternalActionIntent{
				Connector:   ConnectorLark,
				Kind:        ExternalActionSendMessage,
				Recipient:   Contact{Name: "Reporter", Relationship: "press"},
				Summary:     "send quote",
				ConnectorID: "lark-primary",
			},
			reason: "press",
		},
		{
			name: "calendar mutation",
			action: ExternalActionIntent{
				Connector:      ConnectorLark,
				Kind:           ExternalActionUpdateCalendarEvent,
				Summary:        "move a meeting",
				ScheduleImpact: true,
				ConnectorID:    "lark-primary",
			},
			reason: "schedule",
		},
		{
			name: "ambiguous",
			action: ExternalActionIntent{
				Connector:   ConnectorEmail,
				Kind:        ExternalActionSendMessage,
				Summary:     "not enough context",
				Ambiguous:   true,
				ConnectorID: "email-primary",
			},
			reason: "ambiguous",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			decision := engine.Evaluate(tc.action)
			require.True(t, decision.RequiresApproval)
			require.NotEqual(t, RiskLow, decision.Risk)
			require.Contains(t, decision.Reasons, tc.reason)
			require.False(t, decision.AutoExecutable)
		})
	}
}

func TestPolicyAllowsLowRiskAutoWriteWhenConnectorAndMemoryPermitIt(t *testing.T) {
	engine := NewPolicyEngine(DefaultPolicyRules())

	decision := engine.Evaluate(ExternalActionIntent{
		Connector:   ConnectorEmail,
		Kind:        ExternalActionSendMessage,
		Recipient:   Contact{Name: "Sergei", Relationship: "vendor"},
		Summary:     "send three scheduling slots with no commitment",
		ConnectorID: "email-primary",
	})

	require.Equal(t, RiskLow, decision.Risk)
	require.False(t, decision.RequiresApproval)
	require.True(t, decision.AutoExecutable)
	require.Contains(t, decision.RequiredAuditEvents, AuditActionPolicyDecision)
	require.Contains(t, decision.RequiredAuditEvents, AuditActionExternalWrite)
}

func TestPolicyRequiresApprovalForWechatWrites(t *testing.T) {
	engine := NewPolicyEngine(DefaultPolicyRules())

	decision := engine.Evaluate(ExternalActionIntent{
		Connector:   ConnectorWechat,
		Kind:        ExternalActionSendMessage,
		Recipient:   Contact{Name: "Lena", Relationship: "partner"},
		Summary:     "send a short WeChat acknowledgement",
		ConnectorID: "wechat-primary",
	})

	require.Equal(t, RiskMedium, decision.Risk)
	require.True(t, decision.RequiresApproval)
	require.False(t, decision.AutoExecutable)
	require.Contains(t, decision.Reasons, "connector_requires_approval")
	require.Contains(t, decision.RequiredAuditEvents, AuditActionPolicyDecision)
	require.Contains(t, decision.RequiredAuditEvents, AuditActionExternalWrite)
}

func TestPolicyBlocksWritesForReadOnlyConnectors(t *testing.T) {
	engine := NewPolicyEngine(DefaultPolicyRules())

	decision := engine.Evaluate(ExternalActionIntent{
		Connector:   ConnectorRSS,
		Kind:        ExternalActionSendMessage,
		Summary:     "try to post to RSS",
		ConnectorID: "rss-primary",
	})

	require.Equal(t, RiskHigh, decision.Risk)
	require.True(t, decision.RequiresApproval)
	require.False(t, decision.AutoExecutable)
	require.Contains(t, decision.Reasons, "connector_read_only")
}
