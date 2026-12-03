package nerva

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
)

var ErrUnknownCodexEvent = errors.New("unknown codex event")

type AgentRunEventKind string

const (
	AgentRunEventThreadStarted  AgentRunEventKind = "thread_started"
	AgentRunEventTurnStarted    AgentRunEventKind = "turn_started"
	AgentRunEventCommandStarted AgentRunEventKind = "command_started"
	AgentRunEventCommandDone    AgentRunEventKind = "command_done"
	AgentRunEventMessage        AgentRunEventKind = "message"
	AgentRunEventCompleted      AgentRunEventKind = "completed"
)

type AgentRunUsage struct {
	InputTokens           int
	OutputTokens          int
	ReasoningOutputTokens int
}

type AgentRunEvent struct {
	Kind     AgentRunEventKind
	ThreadID string
	ItemID   string
	Command  string
	Text     string
	Usage    AgentRunUsage
}

type codexJSONLEvent struct {
	Type     string `json:"type"`
	ThreadID string `json:"thread_id"`
	Item     struct {
		ID       string `json:"id"`
		Type     string `json:"type"`
		Command  string `json:"command"`
		Status   string `json:"status"`
		ExitCode *int   `json:"exit_code"`
		Text     string `json:"text"`
	} `json:"item"`
	Usage struct {
		InputTokens           int `json:"input_tokens"`
		OutputTokens          int `json:"output_tokens"`
		ReasoningOutputTokens int `json:"reasoning_output_tokens"`
	} `json:"usage"`
}

func ParseCodexExecJSONL(r io.Reader) ([]AgentRunEvent, error) {
	var events []AgentRunEvent
	scanner := bufio.NewScanner(r)
	for scanner.Scan() {
		line := scanner.Bytes()
		if len(line) == 0 {
			continue
		}
		var raw codexJSONLEvent
		if err := json.Unmarshal(line, &raw); err != nil {
			return nil, err
		}
		event, ok := mapCodexEvent(raw)
		if !ok {
			return nil, ErrUnknownCodexEvent
		}
		events = append(events, event)
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}
	return events, nil
}

func mapCodexEvent(raw codexJSONLEvent) (AgentRunEvent, bool) {
	switch raw.Type {
	case "thread.started":
		return AgentRunEvent{Kind: AgentRunEventThreadStarted, ThreadID: raw.ThreadID}, true
	case "turn.started":
		return AgentRunEvent{Kind: AgentRunEventTurnStarted}, true
	case "item.started":
		if raw.Item.Type == "command_execution" {
			return AgentRunEvent{Kind: AgentRunEventCommandStarted, ItemID: raw.Item.ID, Command: raw.Item.Command}, true
		}
	case "item.completed":
		switch raw.Item.Type {
		case "command_execution":
			return AgentRunEvent{Kind: AgentRunEventCommandDone, ItemID: raw.Item.ID, Command: raw.Item.Command}, true
		case "agent_message":
			return AgentRunEvent{Kind: AgentRunEventMessage, ItemID: raw.Item.ID, Text: raw.Item.Text}, true
		}
	case "turn.completed":
		return AgentRunEvent{
			Kind: AgentRunEventCompleted,
			Usage: AgentRunUsage{
				InputTokens:           raw.Usage.InputTokens,
				OutputTokens:          raw.Usage.OutputTokens,
				ReasoningOutputTokens: raw.Usage.ReasoningOutputTokens,
			},
		}, true
	}
	return AgentRunEvent{}, false
}
