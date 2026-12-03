# Nerva Inbox

[简体中文](README.zh-CN.md)

Nerva Inbox is an AI-assisted message processing layer for high-value work conversations.

The product is not intended to replace email, chat, calendar, task, or CRM tools. Its job is to sit above existing communication channels, find the messages that matter, and turn a messy inbox into an actionable queue.

## Product Thesis

Users do not want to migrate their entire workflow into a new all-in-one work platform. Nerva Inbox should therefore avoid becoming a universal inbox, task manager, calendar, CRM, and knowledge base at the same time.

The initial product should optimize for one sharp wedge:

- A specific user group with painful message overload.
- A high-frequency workflow they already perform every day.
- A concrete business outcome that can justify payment.

## Target Users

Good early user segments include:

- Founders managing investors, customers, hiring, partnerships, and internal follow-ups.
- Sales and business development teams tracking high-value external conversations.
- Recruiters managing candidate and hiring-manager communication.
- Customer success teams watching for urgent customer asks and follow-up risk.

The common pattern is not "many messages." It is "missing the wrong message is expensive."

## Core Use Case

Nerva Inbox turns inbound communication into a prioritized action queue:

1. Connect existing channels such as email, Slack, calendar, CRM, or forwarded messages.
2. Identify important messages, pending replies, risks, commitments, and next steps.
3. Draft replies or follow-up actions with source-grounded context.
4. Send the user back to the original tool when the action should happen there.
5. Track unresolved follow-ups until they are handled.

## MVP Scope

The first version should focus on:

- Message ingestion from a small number of channels.
- Importance and urgency ranking.
- Action classification: reply, schedule, delegate, ignore, follow up.
- AI-generated reply drafts.
- Follow-up reminders.
- Source references for every AI judgment.
- Manual review and undo for sensitive actions.

## Non-Goals

For the initial product, Nerva Inbox should not try to become:

- A full email client.
- A full team chat tool.
- A full calendar app.
- A full task management system.
- A full CRM.
- An autonomous agent that sends or deletes messages without review.

## AI Quality Principles

The AI experience should be measured by workflow outcomes, not by generic model capability:

- High recall for important messages.
- Accurate classification of next actions.
- Traceable decisions with links to source messages.
- Low false confidence in ambiguous cases.
- Cost control by reserving deeper reasoning for high-value messages.

## Run locally

Install Node.js 24 and npm, then run these commands from the repository root.

```sh
cd web
npm ci
NERVA_DISABLE_POSTGRES=1 npm run dev
```

Open http://localhost:3000. Use the development unlock token `nerva-local-dev`.
This mode keeps state in memory. For persistent, owner-authenticated operation,
follow the [deployment and recovery runbook](web/ops/README.production.md).

## Repository layout

| Path | Contents |
| --- | --- |
| `web/` | Next.js application, API, Postgres snapshots, and production packaging |
| `cloudflare/email-routing-worker/` | Optional Cloudflare Email Routing relay |
| `connectors/` | Connector specs and fixtures |
| `backend/`, `pkg/nerva/`, `bridge/` | Backend contracts, Go primitives, and bridge design notes |
| `prototype-source/` | Original frontend prototype |

The self-hosted profile supports a single owner, RSS, tasks, snoozing, and optional
forwarded-email ingestion. Agent drafts require a separately isolated Codex runtime.
Production external sends and calendar writes are disabled.

See the [product requirements](docs/PRD.md) and [MIT license](LICENSE).
