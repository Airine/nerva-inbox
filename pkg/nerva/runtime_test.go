package nerva

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestParseCodexExecJSONL(t *testing.T) {
	stream := strings.NewReader(strings.Join([]string{
		`{"type":"thread.started","thread_id":"thr_123"}`,
		`{"type":"turn.started"}`,
		`{"type":"item.started","item":{"id":"item_1","type":"command_execution","command":"bash -lc ls","status":"in_progress"}}`,
		`{"type":"item.completed","item":{"id":"item_1","type":"command_execution","command":"bash -lc ls","status":"completed","exit_code":0}}`,
		`{"type":"item.completed","item":{"id":"item_2","type":"agent_message","text":"I found the issue."}}`,
		`{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":5,"reasoning_output_tokens":2}}`,
	}, "\n"))

	events, err := ParseCodexExecJSONL(stream)

	require.NoError(t, err)
	require.Len(t, events, 6)
	require.Equal(t, AgentRunEventThreadStarted, events[0].Kind)
	require.Equal(t, "thr_123", events[0].ThreadID)
	require.Equal(t, AgentRunEventCommandStarted, events[2].Kind)
	require.Equal(t, "bash -lc ls", events[2].Command)
	require.Equal(t, AgentRunEventMessage, events[4].Kind)
	require.Equal(t, "I found the issue.", events[4].Text)
	require.Equal(t, AgentRunEventCompleted, events[5].Kind)
	require.Equal(t, 10, events[5].Usage.InputTokens)
}

func TestParseCodexExecJSONLRejectsUnknownObjectShape(t *testing.T) {
	events, err := ParseCodexExecJSONL(strings.NewReader(`{"unexpected":true}`))

	require.ErrorIs(t, err, ErrUnknownCodexEvent)
	require.Empty(t, events)
}
