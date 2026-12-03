package nerva

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
)

type ConnectorStatus string

const (
	ConnectorStatusConnected ConnectorStatus = "connected"
	ConnectorStatusPending   ConnectorStatus = "pending"
	ConnectorStatusError     ConnectorStatus = "error"
)

type ConnectorRunStatus string

const (
	ConnectorRunSucceeded ConnectorRunStatus = "succeeded"
	ConnectorRunFailed    ConnectorRunStatus = "failed"
)

type ConnectorAccount struct {
	ID              string
	OwnerID         string
	Provider        Connector
	Status          ConnectorStatus
	EncryptedConfig []byte
	SyncCursor      string
	LastSyncStatus  ConnectorRunStatus
	LastError       string
	LastSyncedAt    time.Time
}

type SourceItem struct {
	ID         string
	AccountID  string
	Connector  Connector
	ProviderID string
	SourceKind string
	Payload    map[string]string
	ReceivedAt time.Time
}

type AuditLog struct {
	ID          string
	OwnerID     string
	Action      AuditAction
	Risk        Risk
	Detail      string
	ReferenceID string
	CreatedAt   time.Time
}

type ConnectorRun struct {
	ID         string
	OwnerID    string
	Provider   Connector
	Status     ConnectorRunStatus
	Cursor     string
	ItemCount  int
	Error      string
	StartedAt  time.Time
	FinishedAt time.Time
}

type ConnectorFixture struct {
	Provider   Connector
	Envelopes  []SourceEnvelope
	NextCursor string
}

type ConnectorSyncResult struct {
	Provider    Connector
	SourceItems []SourceItem
	InboxItems  []InboxItem
	AuditLogs   []AuditLog
	Cursor      string
	Run         ConnectorRun
}

type ConnectorExternalAction struct {
	ID         string
	OwnerID    string
	Provider   Connector
	Kind       ExternalActionKind
	Risk       Risk
	Status     ExternalActionStatus
	Payload    map[string]string
	ApprovalID string
}

type ConnectorActionResult struct {
	ID               string
	Provider         Connector
	Kind             ExternalActionKind
	Status           ExternalActionStatus
	ProviderResultID string
	AuditLogs        []AuditLog
}

type MemoryConnectorService struct {
	normalizer *ConnectorNormalizer
	seen       map[string]struct{}
}

func NewMemoryConnectorService(normalizer *ConnectorNormalizer) *MemoryConnectorService {
	if normalizer == nil {
		normalizer = NewConnectorNormalizer()
	}
	return &MemoryConnectorService{normalizer: normalizer, seen: make(map[string]struct{})}
}

func (s *MemoryConnectorService) Sync(ctx context.Context, account ConnectorAccount, fixture ConnectorFixture) (ConnectorSyncResult, error) {
	startedAt := time.Now().UTC()
	result := ConnectorSyncResult{
		Provider: account.Provider,
		Cursor:   fixture.NextCursor,
		Run: ConnectorRun{
			ID:        uuid.NewString(),
			OwnerID:   account.OwnerID,
			Provider:  account.Provider,
			Status:    ConnectorRunSucceeded,
			Cursor:    fixture.NextCursor,
			StartedAt: startedAt,
		},
	}
	if err := ctx.Err(); err != nil {
		result.Run.Status = ConnectorRunFailed
		result.Run.Error = err.Error()
		result.Run.FinishedAt = time.Now().UTC()
		return result, err
	}
	for _, envelope := range fixture.Envelopes {
		key := account.ID + ":" + envelope.SourceID
		if _, ok := s.seen[key]; ok {
			continue
		}
		s.seen[key] = struct{}{}
		if envelope.AccountID == "" {
			envelope.AccountID = account.ID
		}
		if envelope.Connector == "" {
			envelope.Connector = account.Provider
		}
		source := SourceItem{
			ID:         uuid.NewString(),
			AccountID:  account.ID,
			Connector:  account.Provider,
			ProviderID: envelope.SourceID,
			SourceKind: "message",
			Payload: map[string]string{
				"subject": envelope.Subject,
				"body":    envelope.Body,
			},
			ReceivedAt: envelope.ReceivedAt,
		}
		item := s.normalizer.Normalize(envelope)
		result.SourceItems = append(result.SourceItems, source)
		result.InboxItems = append(result.InboxItems, item)
		result.AuditLogs = append(result.AuditLogs, AuditLog{
			ID:          uuid.NewString(),
			OwnerID:     account.OwnerID,
			Action:      AuditActionConnectorSync,
			Risk:        RiskLow,
			Detail:      fmt.Sprintf("Synced %s item %s", account.Provider, envelope.SourceID),
			ReferenceID: source.ID,
			CreatedAt:   time.Now().UTC(),
		})
	}
	result.Run.ItemCount = len(result.SourceItems)
	result.Run.FinishedAt = time.Now().UTC()
	return result, nil
}

func (s *MemoryConnectorService) ExecuteAction(ctx context.Context, action ConnectorExternalAction) (ConnectorActionResult, error) {
	result := ConnectorActionResult{
		ID:       action.ID,
		Provider: action.Provider,
		Kind:     action.Kind,
		Status:   action.Status,
	}
	if err := ctx.Err(); err != nil {
		return result, err
	}
	if action.Status != ExternalActionReady {
		result.AuditLogs = append(result.AuditLogs, AuditLog{
			ID:          uuid.NewString(),
			OwnerID:     action.OwnerID,
			Action:      AuditActionExternalWriteBlocked,
			Risk:        action.Risk,
			Detail:      fmt.Sprintf("Blocked %s action %s: approval required before provider write", action.Provider, action.ID),
			ReferenceID: action.ID,
			CreatedAt:   time.Now().UTC(),
		})
		return result, ErrActionNotExecutable
	}
	result.AuditLogs = append(result.AuditLogs, AuditLog{
		ID:          uuid.NewString(),
		OwnerID:     action.OwnerID,
		Action:      AuditActionExternalWriteRequested,
		Risk:        action.Risk,
		Detail:      fmt.Sprintf("Policy approved %s action %s before provider write", action.Provider, action.ID),
		ReferenceID: action.ID,
		CreatedAt:   time.Now().UTC(),
	})
	result.Status = ExternalActionExecuted
	result.ProviderResultID = fmt.Sprintf("%s_result_%s", action.Provider, action.ID)
	result.AuditLogs = append(result.AuditLogs, AuditLog{
		ID:          uuid.NewString(),
		OwnerID:     action.OwnerID,
		Action:      AuditActionExternalWrite,
		Risk:        action.Risk,
		Detail:      fmt.Sprintf("Executed %s action %s", action.Provider, action.ID),
		ReferenceID: action.ID,
		CreatedAt:   time.Now().UTC(),
	})
	return result, nil
}
