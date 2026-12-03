package nerva

import (
	"errors"
	"time"
)

var ErrApprovalAlreadyDecided = errors.New("approval already decided")
var ErrApprovalIDMismatch = errors.New("approval id mismatch")
var ErrActionNotExecutable = errors.New("external action is not executable")

type ApprovalKind string

const (
	ApprovalDraft          ApprovalKind = "draft"
	ApprovalExternalAction ApprovalKind = "external_action"
)

type ApprovalStatus string

const (
	ApprovalPending  ApprovalStatus = "pending"
	ApprovalApproved ApprovalStatus = "approved"
	ApprovalRejected ApprovalStatus = "rejected"
)

type Approval struct {
	ID          string
	Kind        ApprovalKind
	OwnerID     string
	Description string
	Status      ApprovalStatus
	DecidedBy   string
	DecidedAt   time.Time
}

func NewApproval(id string, kind ApprovalKind, ownerID string, description string) *Approval {
	return &Approval{
		ID:          id,
		Kind:        kind,
		OwnerID:     ownerID,
		Description: description,
		Status:      ApprovalPending,
	}
}

func (a *Approval) Approve(userID string, at time.Time) error {
	if a.Status != ApprovalPending {
		return ErrApprovalAlreadyDecided
	}
	a.Status = ApprovalApproved
	a.DecidedBy = userID
	a.DecidedAt = at
	return nil
}

func (a *Approval) Reject(userID string, at time.Time) error {
	if a.Status != ApprovalPending {
		return ErrApprovalAlreadyDecided
	}
	a.Status = ApprovalRejected
	a.DecidedBy = userID
	a.DecidedAt = at
	return nil
}

type ExternalActionStatus string

const (
	ExternalActionWaitingAudit    ExternalActionStatus = "waiting_audit"
	ExternalActionWaitingApproval ExternalActionStatus = "waiting_approval"
	ExternalActionReady           ExternalActionStatus = "ready"
	ExternalActionExecuted        ExternalActionStatus = "executed"
)

type ExternalAction struct {
	ID               string
	Kind             ExternalActionKind
	Risk             Risk
	RequiresApproval bool
	ApprovalID       string
	Status           ExternalActionStatus
	ProviderResultID string
	audits           map[AuditAction]bool
}

func NewExternalAction(id string, kind ExternalActionKind, risk Risk, requiresApproval bool) *ExternalAction {
	status := ExternalActionWaitingAudit
	if requiresApproval {
		status = ExternalActionWaitingApproval
	}
	return &ExternalAction{
		ID:               id,
		Kind:             kind,
		Risk:             risk,
		RequiresApproval: requiresApproval,
		Status:           status,
		audits:           make(map[AuditAction]bool),
	}
}

func (a *ExternalAction) AttachApproval(approvalID string) error {
	a.ApprovalID = approvalID
	if a.RequiresApproval {
		a.Status = ExternalActionWaitingApproval
	}
	return nil
}

func (a *ExternalAction) MarkApproved(approvalID string) error {
	if a.ApprovalID != "" && a.ApprovalID != approvalID {
		return ErrApprovalIDMismatch
	}
	a.Status = ExternalActionReady
	return nil
}

func (a *ExternalAction) RecordAudit(action AuditAction) {
	a.audits[action] = true
	if !a.RequiresApproval && a.audits[AuditActionPolicyDecision] {
		a.Status = ExternalActionReady
	}
}

func (a *ExternalAction) CanExecute() bool {
	return a.Status == ExternalActionReady
}

func (a *ExternalAction) MarkExecuted(providerResultID string) error {
	if !a.CanExecute() {
		return ErrActionNotExecutable
	}
	a.ProviderResultID = providerResultID
	a.Status = ExternalActionExecuted
	return nil
}
