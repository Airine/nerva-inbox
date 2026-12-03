package nerva

import (
	"context"
	"fmt"
	"os/exec"
	"sort"
	"strings"

	"github.com/google/uuid"
)

type AgentRunInput struct {
	Prompt  string
	Context map[string]string
}

type AgentRun struct {
	ID     string
	Status string
}

type RuntimeAdapter interface {
	StartRun(ctx context.Context, input AgentRunInput) (*AgentRun, error)
	StreamRun(ctx context.Context, runID string) ([]AgentRunEvent, error)
	CancelRun(ctx context.Context, runID string) error
	ResumeRun(ctx context.Context, runID string, input AgentRunInput) (*AgentRun, error)
}

type CodexExecConfig struct {
	CodexPath string
	Cwd       string
	Model     string
	Sandbox   string
}

type CodexExecRuntime struct {
	cfg CodexExecConfig
}

type CodexCommand struct {
	Path string
	Args []string
	Dir  string
}

func NewCodexExecRuntime(cfg CodexExecConfig) *CodexExecRuntime {
	if cfg.CodexPath == "" {
		cfg.CodexPath = "codex"
	}
	if cfg.Sandbox == "" {
		cfg.Sandbox = "workspace-write"
	}
	return &CodexExecRuntime{cfg: cfg}
}

func (r *CodexExecRuntime) CommandFor(input AgentRunInput) CodexCommand {
	args := []string{"exec", "--json"}
	if r.cfg.Model != "" {
		args = append(args, "--model", r.cfg.Model)
	}
	args = append(args, "--sandbox", r.cfg.Sandbox, formatPrompt(input))
	return CodexCommand{Path: r.cfg.CodexPath, Args: args, Dir: r.cfg.Cwd}
}

func (r *CodexExecRuntime) StartRun(ctx context.Context, input AgentRunInput) (*AgentRun, error) {
	command := r.CommandFor(input)
	cmd := exec.CommandContext(ctx, command.Path, command.Args...)
	cmd.Dir = command.Dir
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	events, err := ParseCodexExecJSONL(stdout)
	if waitErr := cmd.Wait(); err == nil {
		err = waitErr
	}
	if err != nil {
		return nil, err
	}
	run := &AgentRun{ID: uuid.NewString(), Status: "completed"}
	if len(events) > 0 && events[0].ThreadID != "" {
		run.ID = events[0].ThreadID
	}
	return run, ctx.Err()
}

func (r *CodexExecRuntime) StreamRun(context.Context, string) ([]AgentRunEvent, error) {
	return nil, fmt.Errorf("codex exec streams during StartRun; persisted streaming is handled by bridge storage")
}

func (r *CodexExecRuntime) CancelRun(context.Context, string) error {
	return fmt.Errorf("codex exec cancellation is process-scoped and must be handled by the bridge supervisor")
}

func (r *CodexExecRuntime) ResumeRun(context.Context, string, AgentRunInput) (*AgentRun, error) {
	return nil, fmt.Errorf("codex exec resume is not enabled in this adapter")
}

type MemoryRuntime struct {
	events []AgentRunEvent
	runs   map[string]*AgentRun
}

func NewMemoryRuntime(events []AgentRunEvent) *MemoryRuntime {
	return &MemoryRuntime{events: events, runs: make(map[string]*AgentRun)}
}

func (r *MemoryRuntime) StartRun(context.Context, AgentRunInput) (*AgentRun, error) {
	run := &AgentRun{ID: uuid.NewString(), Status: "completed"}
	r.runs[run.ID] = run
	return run, nil
}

func (r *MemoryRuntime) StreamRun(_ context.Context, runID string) ([]AgentRunEvent, error) {
	if _, ok := r.runs[runID]; !ok {
		return nil, fmt.Errorf("agent run not found: %s", runID)
	}
	return append([]AgentRunEvent(nil), r.events...), nil
}

func (r *MemoryRuntime) CancelRun(_ context.Context, runID string) error {
	run, ok := r.runs[runID]
	if !ok {
		return fmt.Errorf("agent run not found: %s", runID)
	}
	run.Status = "cancelled"
	return nil
}

func (r *MemoryRuntime) ResumeRun(ctx context.Context, runID string, input AgentRunInput) (*AgentRun, error) {
	if _, ok := r.runs[runID]; !ok {
		return nil, fmt.Errorf("agent run not found: %s", runID)
	}
	return r.StartRun(ctx, input)
}

func formatPrompt(input AgentRunInput) string {
	if len(input.Context) == 0 {
		return input.Prompt
	}
	keys := make([]string, 0, len(input.Context))
	for key := range input.Context {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	var b strings.Builder
	b.WriteString(input.Prompt)
	b.WriteString("\n\n<context>\n")
	for _, key := range keys {
		b.WriteString(key)
		b.WriteString(": ")
		b.WriteString(input.Context[key])
		b.WriteString("\n")
	}
	b.WriteString("</context>")
	return b.String()
}
