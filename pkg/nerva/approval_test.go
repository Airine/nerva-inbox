package nerva

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestApprovalStateTransitions(t *testing.T) {
	now := time.Date(2026, 6, 8, 9, 30, 0, 0, time.UTC)
	approval := NewApproval("appr_1", ApprovalExternalAction, "owner_1", "send email reply")

	require.Equal(t, ApprovalPending, approval.Status)
	require.NoError(t, approval.Approve("owner_1", now))
	require.Equal(t, ApprovalApproved, approval.Status)
	require.Equal(t, "owner_1", approval.DecidedBy)
	require.Equal(t, now, approval.DecidedAt)

	require.ErrorIs(t, approval.Reject("owner_1", now.Add(time.Minute)), ErrApprovalAlreadyDecided)
}

func TestRejectedApprovalCannotBeApproved(t *testing.T) {
	now := time.Date(2026, 6, 8, 9, 30, 0, 0, time.UTC)
	approval := NewApproval("appr_2", ApprovalDraft, "owner_1", "draft reply")

	require.NoError(t, approval.Reject("owner_1", now))
	require.Equal(t, ApprovalRejected, approval.Status)
	require.ErrorIs(t, approval.Approve("owner_1", now.Add(time.Minute)), ErrApprovalAlreadyDecided)
}

func TestExternalActionExecutionGate(t *testing.T) {
	action := NewExternalAction("act_1", ExternalActionSendMessage, RiskMedium, true)

	require.False(t, action.CanExecute())
	require.NoError(t, action.AttachApproval("appr_1"))
	require.False(t, action.CanExecute())

	require.NoError(t, action.MarkApproved("appr_1"))
	require.True(t, action.CanExecute())

	require.NoError(t, action.MarkExecuted("provider-message-id"))
	require.Equal(t, ExternalActionExecuted, action.Status)
	require.Equal(t, "provider-message-id", action.ProviderResultID)
}

func TestLowRiskAutoApprovedActionCanExecuteAfterAuditPolicyDecision(t *testing.T) {
	action := NewExternalAction("act_2", ExternalActionSendMessage, RiskLow, false)

	require.False(t, action.CanExecute())
	action.RecordAudit(AuditActionPolicyDecision)
	require.True(t, action.CanExecute())
}
