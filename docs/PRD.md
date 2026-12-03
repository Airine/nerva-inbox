# Nerva Inbox PRD

- Version: 0.1
- Date: 2026-06-08
- Status: Draft

## 1. Summary

Nerva Inbox is an AI-assisted message processing layer for people whose work depends on not missing important conversations.

It should not start as a replacement for email, Slack, calendar, tasks, CRM, or meetings. The better strategy is to integrate with existing tools, identify the messages that matter, and help the user act faster with less missed follow-up.

## 2. Product Insight

The key lesson from the "target triangle" framework is that a product cannot cheaply optimize for all of these at once:

- Broad user base.
- High-frequency daily workflow.
- Strong willingness to pay.

Trying to hit all three usually pushes the product toward a large, complex, all-in-one work platform. That creates migration friction, unclear differentiation, high AI cost, and weak willingness to pay.

Nerva Inbox should instead choose a narrower wedge where the pain is acute and measurable.

## 3. Problem

Knowledge workers receive messages across too many channels. The hard problem is not reading everything. The hard problem is knowing what deserves attention now, what can wait, what needs a reply, and what follow-up will become expensive if missed.

Existing tools already hold the messages. They usually do not provide a reliable decision layer across channels.

## 4. Target Users

### Primary Early Users

- Founders handling investors, customers, hiring, partnerships, and internal commitments.
- Sales and business development users managing high-value leads and relationships.
- Recruiters coordinating candidate pipelines.
- Customer success users monitoring urgent customer asks and unresolved follow-ups.

### Selection Criteria

Early users should satisfy these conditions:

- They receive important work messages daily.
- They already use multiple communication tools.
- Missed replies or slow follow-ups have visible business cost.
- They can judge whether the AI is useful within a few days.
- They have enough willingness to pay for reduced risk or saved time.

## 5. Positioning

Nerva Inbox is a decision and action layer above existing communication tools.

It should:

- Find high-value messages.
- Explain why they matter.
- Convert them into clear next actions.
- Draft responses.
- Track unresolved follow-ups.
- Keep users anchored in their existing tools when appropriate.

It should not ask users to migrate their entire workflow at the beginning.

## 6. MVP

### In Scope

- Ingest messages from one or two initial sources.
- Show a unified prioritized inbox.
- Classify messages into action states:
  - Reply needed.
  - Waiting on someone.
  - Schedule or reschedule.
  - Delegate.
  - FYI or ignore.
  - Follow up later.
- Generate reply drafts using available context.
- Show source evidence behind AI decisions.
- Create reminders for unresolved follow-ups.
- Allow users to correct AI classifications.

### Out of Scope

- Full email client replacement.
- Full chat client replacement.
- Calendar replacement.
- CRM replacement.
- General task management.
- Fully autonomous sending, deletion, or archiving.
- Broad consumer inbox use cases.

## 7. Key Workflows

### Daily Review

1. User opens Nerva Inbox.
2. Nerva shows the highest-priority messages first.
3. Each item has a short explanation, suggested action, and source link.
4. User approves, edits, snoozes, delegates, or dismisses.

### Reply Drafting

1. User selects a message requiring a reply.
2. Nerva generates a draft based on message history and user context.
3. User edits or approves the draft.
4. Final send happens either through Nerva if integration permits, or in the original tool.

### Follow-Up Tracking

1. Nerva detects a commitment or unresolved ask.
2. It creates a follow-up item with due timing.
3. If the conversation remains unresolved, Nerva resurfaces it.
4. User marks it done, snoozes it, or sends a follow-up.

## 8. Success Metrics

### Product Metrics

- Daily active usage among target users.
- Percentage of opened sessions that result in at least one handled item.
- Reduction in overdue follow-ups.
- Draft acceptance or edit rate.
- User correction rate for classifications.
- Retention after 7 and 30 days.

### AI Quality Metrics

- Recall of important messages.
- Precision of priority ranking.
- Accuracy of action classification.
- Rate of hallucinated or unsupported reasoning.
- User trust indicators, such as source-reference clicks and manual overrides.
- Cost per processed message and cost per handled action.

## 9. Product Principles

- Preserve the original tools instead of forcing migration.
- Make AI decisions auditable.
- Prefer human approval for sensitive actions.
- Optimize for missed-opportunity reduction, not generic inbox cleanliness.
- Keep the first workflow narrow enough that users understand the value quickly.
- Avoid building a broad platform before one segment shows strong retention.

## 10. Risks

- The product becomes too broad and loses a clear buyer.
- AI classification misses important messages, causing trust loss.
- Integrations become the main bottleneck before the workflow is validated.
- The product saves time but does not create enough willingness to pay.
- AI inference cost grows faster than user value.

## 11. Open Questions

- Which first user segment should be prioritized?
- Which first message source should be integrated?
- Should the MVP optimize for individual users or small teams?
- What actions should Nerva be allowed to perform directly?
- What level of source context is required for users to trust AI judgments?

## 12. Recommended Next Step

Choose one early wedge before writing product flows or implementation architecture.

Recommended wedge: founders or sales/BD users managing high-value external relationships. This segment has frequent message volume, clear missed-opportunity cost, and a stronger willingness to pay than general personal inbox users.
