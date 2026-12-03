package nerva

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCodexExecRuntimeBuildsLeastPrivilegeCommand(t *testing.T) {
	runtime := NewCodexExecRuntime(CodexExecConfig{
		CodexPath: "/usr/local/bin/codex",
		Cwd:       "/repo",
		Model:     "gpt-5.5",
		Sandbox:   "workspace-write",
	})

	command := runtime.CommandFor(AgentRunInput{
		Prompt: "Summarize inbox item",
		Context: map[string]string{
			"inboxItemId": "inbox_1",
		},
	})

	require.Equal(t, "/usr/local/bin/codex", command.Path)
	require.Equal(t, "/repo", command.Dir)
	require.Equal(t, []string{
		"exec",
		"--json",
		"--model", "gpt-5.5",
		"--sandbox", "workspace-write",
		"Summarize inbox item\n\n<context>\ninboxItemId: inbox_1\n</context>",
	}, command.Args)
}

func TestMemoryRuntimeStreamsParsedEvents(t *testing.T) {
	runtime := NewMemoryRuntime([]AgentRunEvent{
		{Kind: AgentRunEventThreadStarted, ThreadID: "thr_1"},
		{Kind: AgentRunEventMessage, Text: "ready"},
	})

	run, err := runtime.StartRun(context.Background(), AgentRunInput{Prompt: "hello"})
	require.NoError(t, err)
	require.NotEmpty(t, run.ID)

	events, err := runtime.StreamRun(context.Background(), run.ID)
	require.NoError(t, err)
	require.Equal(t, "thr_1", events[0].ThreadID)
	require.Equal(t, "ready", events[1].Text)
}
