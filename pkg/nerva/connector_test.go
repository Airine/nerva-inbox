package nerva

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestNormalizeEmailMessageCreatesConfirmInboxItemWithSourceTrace(t *testing.T) {
	normalizer := NewConnectorNormalizer()
	receivedAt := time.Date(2026, 6, 8, 8, 45, 0, 0, time.UTC)

	item := normalizer.Normalize(SourceEnvelope{
		Connector:  ConnectorEmail,
		AccountID:  "email-primary",
		SourceID:   "msg_123",
		From:       Contact{Name: "Tomas", Relationship: "candidate"},
		Subject:    "Re: Staff ML role",
		Body:       "I have a question about equity refresh and start date.",
		ReceivedAt: receivedAt,
		Topics:     []string{"hiring"},
	})

	require.Equal(t, ConnectorEmail, item.Source.Connector)
	require.Equal(t, "email-primary", item.Source.AccountID)
	require.Equal(t, "msg_123", item.Source.ProviderID)
	require.Equal(t, InboxGroupConfirm, item.Group)
	require.Equal(t, RiskMedium, item.Risk)
	require.True(t, item.NeedsDraft)
	require.False(t, item.NeedsDecision)
}

func TestNormalizeRSSItemCreatesReadLaterItem(t *testing.T) {
	normalizer := NewConnectorNormalizer()

	item := normalizer.Normalize(SourceEnvelope{
		Connector: ConnectorRSS,
		AccountID: "rss-feeds",
		SourceID:  "paper-1",
		Subject:   "LLM-as-judge calibration",
		Body:      "New paper from research feed",
		Topics:    []string{"research"},
	})

	require.Equal(t, InboxGroupLater, item.Group)
	require.Equal(t, RiskLow, item.Risk)
	require.False(t, item.NeedsDraft)
	require.False(t, item.NeedsDecision)
}

func TestConnectorCapabilitiesExposeAllowedWrites(t *testing.T) {
	require.True(t, ConnectorCapabilities(ConnectorEmail).CanSendMessage)
	require.True(t, ConnectorCapabilities(ConnectorWechat).CanSendMessage)
	require.True(t, ConnectorCapabilities(ConnectorWechat).RequiresApprovalForWrites)
	require.True(t, ConnectorCapabilities(ConnectorLark).CanSendMessage)
	require.True(t, ConnectorCapabilities(ConnectorLark).CanCreateCalendarEvent)
	require.True(t, ConnectorCapabilities(ConnectorLark).CanUpdateCalendarEvent)
	require.False(t, ConnectorCapabilities(ConnectorRSS).CanSendMessage)
	require.True(t, ConnectorCapabilities(ConnectorRSS).ReadOnly)
}
