package nerva

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestLarkCLIAdapterBuildsMessageSendCommand(t *testing.T) {
	adapter := NewLarkCLIAdapter(LarkCLIConfig{Path: "lark-cli", Profile: "maya"})

	command := adapter.SendMessageCommand(LarkMessageSend{
		ChatID: "oc_123",
		Text:   "Hello from Nerva",
		As:     LarkIdentityUser,
	})

	require.Equal(t, "lark-cli", command.Path)
	require.Equal(t, []string{
		"--profile", "maya",
		"im", "+messages-send",
		"--as", "user",
		"--chat-id", "oc_123",
		"--text", "Hello from Nerva",
	}, command.Args)
	require.Equal(t, ConnectorLark, command.Connector)
	require.Equal(t, ExternalActionSendMessage, command.Kind)
}

func TestLarkCLIAdapterBuildsCalendarCommands(t *testing.T) {
	adapter := NewLarkCLIAdapter(LarkCLIConfig{Path: "lark-cli"})

	agenda := adapter.CalendarAgendaCommand(LarkCalendarAgenda{
		Start:      "2026-06-08",
		End:        "2026-06-09",
		CalendarID: "primary",
	})
	create := adapter.CalendarCreateCommand(LarkCalendarEvent{
		Title:      "Investor dinner",
		Start:      "2026-06-11T19:00:00+08:00",
		End:        "2026-06-11T21:00:00+08:00",
		Attendees:  []string{"ana@example.com", "maya@example.com"},
		CalendarID: "primary",
	})

	require.Equal(t, []string{
		"calendar", "+agenda",
		"--start", "2026-06-08",
		"--end", "2026-06-09",
		"--calendar-id", "primary",
	}, agenda.Args)
	require.Equal(t, ConnectorLark, agenda.Connector)
	require.Equal(t, []string{
		"calendar", "+create",
		"--title", "Investor dinner",
		"--start", "2026-06-11T19:00:00+08:00",
		"--end", "2026-06-11T21:00:00+08:00",
		"--attendee", "ana@example.com",
		"--attendee", "maya@example.com",
		"--calendar-id", "primary",
	}, create.Args)
	require.Equal(t, ExternalActionCreateCalendarEvent, create.Kind)
}

func TestWechatChuAPIOperationsStayApprovalGated(t *testing.T) {
	adapter := NewChuAPIAdapter(ChuAPIConfig{BaseURL: "https://wx.chuapi.com", AppID: "wx_app", Token: "finder_token"})

	qr := adapter.LoginQRCodeOperation()
	send := adapter.SendMessageOperation(WechatMessageSend{
		ConversationID: "room_123",
		Text:           "Need your confirmation before I send this",
	})

	require.Equal(t, ConnectorWechat, qr.Connector)
	require.Equal(t, ConnectorOperationLoginQRCode, qr.Operation)
	require.Equal(t, "https://wx.chuapi.com", qr.BaseURL)
	require.True(t, send.RequiresApproval)
	require.Equal(t, ConnectorWechat, send.Connector)
	require.Equal(t, ExternalActionSendMessage, send.Kind)
	require.Equal(t, map[string]string{
		"appId":          "wx_app",
		"conversationId": "room_123",
		"text":           "Need your confirmation before I send this",
	}, send.Fields)

	qrRequest := adapter.LoginQRCodeRequest(WechatLoginQRCodeRequest{RegionID: "320000", DeviceType: "ipad"})
	require.Equal(t, "POST", qrRequest.Method)
	require.Equal(t, "https://wx.chuapi.com/finder/v2/api/login/getLoginQrCode", qrRequest.URL)
	require.Equal(t, "finder_token", qrRequest.Headers["X-finder-TOKEN"])
	require.Equal(t, map[string]any{
		"appId":    "wx_app",
		"proxyIp":  "",
		"regionId": "320000",
		"type":     "ipad",
	}, qrRequest.JSON)

	sendRequest := adapter.SendMessageRequest(WechatMessageSend{
		ConversationID: "10000000000@chatroom",
		Text:           "@张三 你好，测试消息发送",
		AtWxID:         "wxid_fixture_contact",
	})
	require.Equal(t, "POST", sendRequest.Method)
	require.Equal(t, "https://wx.chuapi.com/finder/v2/api/message/postText", sendRequest.URL)
	require.Equal(t, "finder_token", sendRequest.Headers["X-finder-TOKEN"])
	require.Equal(t, map[string]any{
		"appId":   "wx_app",
		"toWxid":  "10000000000@chatroom",
		"content": "@张三 你好，测试消息发送",
		"ats":     "wxid_fixture_contact",
	}, sendRequest.JSON)
}

func TestEmailAdapterSeparatesConnectorFromProvider(t *testing.T) {
	adapter := NewEmailAdapter(EmailConfig{Provider: EmailProviderGmail, Account: "owner@example.com"})

	send := adapter.SendMessageOperation(EmailMessageSend{
		To:      []string{"ana@example.com"},
		Subject: "Re: Term sheet",
		Body:    "Thanks, I will review.",
	})

	require.Equal(t, ConnectorEmail, send.Connector)
	require.Equal(t, EmailProviderGmail, send.Provider)
	require.Equal(t, ExternalActionSendMessage, send.Kind)
	require.False(t, send.RequiresApproval)
	require.Equal(t, "owner@example.com", send.Account)
}
