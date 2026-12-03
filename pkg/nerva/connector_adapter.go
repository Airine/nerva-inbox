package nerva

import "strings"

type ConnectorOperation string

const (
	ConnectorOperationLoginQRCode ConnectorOperation = "login_qrcode"
	ConnectorOperationSync        ConnectorOperation = "sync"
)

type ConnectorCommand struct {
	Connector Connector
	Kind      ExternalActionKind
	Path      string
	Args      []string
}

type ConnectorOperationSpec struct {
	Connector        Connector
	Operation        ConnectorOperation
	Kind             ExternalActionKind
	BaseURL          string
	Provider         EmailProvider
	Account          string
	RequiresApproval bool
	Fields           map[string]string
}

type LarkIdentity string

const (
	LarkIdentityUser LarkIdentity = "user"
	LarkIdentityBot  LarkIdentity = "bot"
)

type LarkCLIConfig struct {
	Path    string
	Profile string
}

type LarkCLIAdapter struct {
	cfg LarkCLIConfig
}

type LarkMessageSend struct {
	ChatID string
	Text   string
	As     LarkIdentity
}

type LarkCalendarAgenda struct {
	Start      string
	End        string
	CalendarID string
}

type LarkCalendarEvent struct {
	Title      string
	Start      string
	End        string
	Attendees  []string
	CalendarID string
}

func NewLarkCLIAdapter(cfg LarkCLIConfig) *LarkCLIAdapter {
	if cfg.Path == "" {
		cfg.Path = "lark-cli"
	}
	return &LarkCLIAdapter{cfg: cfg}
}

func (a *LarkCLIAdapter) SendMessageCommand(input LarkMessageSend) ConnectorCommand {
	args := a.baseArgs("im", "+messages-send")
	if input.As != "" {
		args = append(args, "--as", string(input.As))
	}
	args = append(args, "--chat-id", input.ChatID, "--text", input.Text)
	return ConnectorCommand{
		Connector: ConnectorLark,
		Kind:      ExternalActionSendMessage,
		Path:      a.cfg.Path,
		Args:      args,
	}
}

func (a *LarkCLIAdapter) CalendarAgendaCommand(input LarkCalendarAgenda) ConnectorCommand {
	args := a.baseArgs("calendar", "+agenda")
	if input.Start != "" {
		args = append(args, "--start", input.Start)
	}
	if input.End != "" {
		args = append(args, "--end", input.End)
	}
	if input.CalendarID != "" {
		args = append(args, "--calendar-id", input.CalendarID)
	}
	return ConnectorCommand{
		Connector: ConnectorLark,
		Path:      a.cfg.Path,
		Args:      args,
	}
}

func (a *LarkCLIAdapter) CalendarCreateCommand(input LarkCalendarEvent) ConnectorCommand {
	args := a.baseArgs("calendar", "+create")
	args = append(args, "--title", input.Title, "--start", input.Start, "--end", input.End)
	for _, attendee := range input.Attendees {
		args = append(args, "--attendee", attendee)
	}
	if input.CalendarID != "" {
		args = append(args, "--calendar-id", input.CalendarID)
	}
	return ConnectorCommand{
		Connector: ConnectorLark,
		Kind:      ExternalActionCreateCalendarEvent,
		Path:      a.cfg.Path,
		Args:      args,
	}
}

func (a *LarkCLIAdapter) baseArgs(command ...string) []string {
	args := make([]string, 0, len(command)+2)
	if a.cfg.Profile != "" {
		args = append(args, "--profile", a.cfg.Profile)
	}
	return append(args, command...)
}

type ChuAPIConfig struct {
	BaseURL string
	AppID   string
	Token   string
}

type ChuAPIAdapter struct {
	cfg ChuAPIConfig
}

type WechatMessageSend struct {
	ConversationID string
	Text           string
	AtWxID         string
}

type WechatLoginQRCodeRequest struct {
	RegionID   string
	ProxyIP    string
	DeviceType string
}

type ConnectorHTTPRequest struct {
	Method  string
	URL     string
	Headers map[string]string
	JSON    map[string]any
}

func NewChuAPIAdapter(cfg ChuAPIConfig) *ChuAPIAdapter {
	cfg.BaseURL = strings.TrimRight(cfg.BaseURL, "/")
	return &ChuAPIAdapter{cfg: cfg}
}

func (a *ChuAPIAdapter) LoginQRCodeOperation() ConnectorOperationSpec {
	return ConnectorOperationSpec{
		Connector: ConnectorWechat,
		Operation: ConnectorOperationLoginQRCode,
		BaseURL:   a.cfg.BaseURL,
		Fields: map[string]string{
			"appId": a.cfg.AppID,
		},
	}
}

func (a *ChuAPIAdapter) LoginQRCodeRequest(input WechatLoginQRCodeRequest) ConnectorHTTPRequest {
	if input.DeviceType == "" {
		input.DeviceType = "ipad"
	}
	return ConnectorHTTPRequest{
		Method:  "POST",
		URL:     a.cfg.BaseURL + "/finder/v2/api/login/getLoginQrCode",
		Headers: a.headers(),
		JSON: map[string]any{
			"appId":    a.cfg.AppID,
			"proxyIp":  input.ProxyIP,
			"regionId": input.RegionID,
			"type":     input.DeviceType,
		},
	}
}

func (a *ChuAPIAdapter) SendMessageOperation(input WechatMessageSend) ConnectorOperationSpec {
	return ConnectorOperationSpec{
		Connector:        ConnectorWechat,
		Kind:             ExternalActionSendMessage,
		BaseURL:          a.cfg.BaseURL,
		RequiresApproval: true,
		Fields: map[string]string{
			"appId":          a.cfg.AppID,
			"conversationId": input.ConversationID,
			"text":           input.Text,
		},
	}
}

func (a *ChuAPIAdapter) SendMessageRequest(input WechatMessageSend) ConnectorHTTPRequest {
	body := map[string]any{
		"appId":   a.cfg.AppID,
		"toWxid":  input.ConversationID,
		"content": input.Text,
	}
	if input.AtWxID != "" {
		body["ats"] = input.AtWxID
	}
	return ConnectorHTTPRequest{
		Method:  "POST",
		URL:     a.cfg.BaseURL + "/finder/v2/api/message/postText",
		Headers: a.headers(),
		JSON:    body,
	}
}

func (a *ChuAPIAdapter) headers() map[string]string {
	headers := map[string]string{"Content-Type": "application/json"}
	if a.cfg.Token != "" {
		headers["X-finder-TOKEN"] = a.cfg.Token
	}
	return headers
}

type EmailProvider string

const (
	EmailProviderGeneric EmailProvider = "generic"
	EmailProviderGmail   EmailProvider = "gmail"
)

type EmailConfig struct {
	Provider EmailProvider
	Account  string
}

type EmailAdapter struct {
	cfg EmailConfig
}

type EmailMessageSend struct {
	To      []string
	Subject string
	Body    string
}

func NewEmailAdapter(cfg EmailConfig) *EmailAdapter {
	if cfg.Provider == "" {
		cfg.Provider = EmailProviderGeneric
	}
	return &EmailAdapter{cfg: cfg}
}

func (a *EmailAdapter) SendMessageOperation(input EmailMessageSend) ConnectorOperationSpec {
	fields := map[string]string{
		"account": a.cfg.Account,
		"subject": input.Subject,
		"body":    input.Body,
	}
	if len(input.To) > 0 {
		fields["to"] = input.To[0]
	}
	return ConnectorOperationSpec{
		Connector: ConnectorEmail,
		Kind:      ExternalActionSendMessage,
		Provider:  a.cfg.Provider,
		Account:   a.cfg.Account,
		Fields:    fields,
	}
}
