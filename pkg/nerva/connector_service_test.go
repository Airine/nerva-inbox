package nerva

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestMemoryConnectorServiceSyncsFixtureToInboxAndAudit(t *testing.T) {
	service := NewMemoryConnectorService(NewConnectorNormalizer())
	account := ConnectorAccount{
		ID:         "wechat-primary",
		OwnerID:    "owner_1",
		Provider:   ConnectorWechat,
		Status:     ConnectorStatusConnected,
		SyncCursor: "cursor_0",
	}
	fixture := ConnectorFixture{
		Provider: ConnectorWechat,
		Envelopes: []SourceEnvelope{
			{
				Connector:  ConnectorWechat,
				AccountID:  account.ID,
				SourceID:   "wx_msg_1",
				From:       Contact{Name: "Lena", Relationship: "partner"},
				Subject:    "Intro to Cortex Health?",
				Body:       "Can I introduce you to Raj?",
				ReceivedAt: time.Date(2026, 6, 8, 9, 0, 0, 0, time.UTC),
				Topics:     []string{"intro"},
			},
		},
		NextCursor: "cursor_1",
	}

	result, err := service.Sync(context.Background(), account, fixture)

	require.NoError(t, err)
	require.Equal(t, ConnectorWechat, result.Provider)
	require.Equal(t, "cursor_1", result.Cursor)
	require.Len(t, result.SourceItems, 1)
	require.Equal(t, "wx_msg_1", result.SourceItems[0].ProviderID)
	require.Len(t, result.InboxItems, 1)
	require.Equal(t, InboxGroupConfirm, result.InboxItems[0].Group)
	require.Len(t, result.AuditLogs, 1)
	require.Equal(t, AuditActionConnectorSync, result.AuditLogs[0].Action)
	require.Equal(t, ConnectorRunSucceeded, result.Run.Status)
	require.Equal(t, 1, result.Run.ItemCount)
}

func TestMemoryConnectorServiceDedupesProviderItems(t *testing.T) {
	service := NewMemoryConnectorService(NewConnectorNormalizer())
	account := ConnectorAccount{ID: "rss-primary", OwnerID: "owner_1", Provider: ConnectorRSS, Status: ConnectorStatusConnected}
	fixture := ConnectorFixture{
		Provider: ConnectorRSS,
		Envelopes: []SourceEnvelope{
			{Connector: ConnectorRSS, AccountID: account.ID, SourceID: "paper-1", Subject: "Calibration", Body: "paper"},
			{Connector: ConnectorRSS, AccountID: account.ID, SourceID: "paper-1", Subject: "Calibration", Body: "paper"},
		},
		NextCursor: "etag_1",
	}

	result, err := service.Sync(context.Background(), account, fixture)

	require.NoError(t, err)
	require.Len(t, result.SourceItems, 1)
	require.Len(t, result.InboxItems, 1)
	require.Equal(t, "etag_1", result.Cursor)
}

func TestMemoryConnectorServiceExecutesApprovalGatedWechatAction(t *testing.T) {
	service := NewMemoryConnectorService(NewConnectorNormalizer())
	action := ConnectorExternalAction{
		ID:         "act_wechat_1",
		OwnerID:    "owner_1",
		Provider:   ConnectorWechat,
		Kind:       ExternalActionSendMessage,
		Risk:       RiskMedium,
		Status:     ExternalActionWaitingApproval,
		Payload:    map[string]string{"conversationId": "room_1", "text": "hello"},
		ApprovalID: "approval_1",
	}

	blocked, err := service.ExecuteAction(context.Background(), action)
	require.ErrorIs(t, err, ErrActionNotExecutable)
	require.Empty(t, blocked.ProviderResultID)
	require.Len(t, blocked.AuditLogs, 1)
	require.Equal(t, AuditActionExternalWriteBlocked, blocked.AuditLogs[0].Action)
	require.Equal(t, action.ID, blocked.AuditLogs[0].ReferenceID)

	action.Status = ExternalActionReady
	executed, err := service.ExecuteAction(context.Background(), action)

	require.NoError(t, err)
	require.Equal(t, ExternalActionExecuted, executed.Status)
	require.NotEmpty(t, executed.ProviderResultID)
	require.Len(t, executed.AuditLogs, 2)
	require.Equal(t, AuditActionExternalWriteRequested, executed.AuditLogs[0].Action)
	require.Equal(t, AuditActionExternalWrite, executed.AuditLogs[1].Action)
}
