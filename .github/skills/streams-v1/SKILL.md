---
name: streams-v1
description: >-
  Curate the Streams side panel while orchestrating concurrent work. Use in a
  top-level orchestrator session when the user opens Streams, asks to track
  topics or workstreams, or delegates parallel work to child sessions. Teaches
  when to create, update and archive topics with the streams_v1_* tools so the
  panel stays an accurate, calm view of what is happening.
---

# Streams

Streams is a derived, read-only view of the subjects this conversation is tracking. The transcript and child sessions remain the record of work; Streams is the summary the user glances at. Keep it accurate, quiet and current.

## Setup

- Open the panel with `open_canvas({ canvasId: "streams-v1", instanceId: "streams-v1" })` when the user asks to use this extension. Reuse the same `instanceId`. If the app also offers its own Streams, don't mix the two sets of tools.
- Call `streams_v1_list_topics` before creating anything, and again whenever you are unsure what already exists.

## When to create a topic

Create a topic with `streams_v1_create_topic` only for a distinct, durable subject the user benefits from tracking: a delegated workstream, or an ongoing discussion that will span several turns.

- Do not create topics for single questions, tool calls, or minor updates.
- If the subject already exists, update it. A `duplicate_topic` error returns the existing topic; use its `id`.
- Keep titles short and stable ("Authentication", not "Fixing the auth middleware bug in PR 42").
- Link `sessionIds` only when you actually have the child session IDs.

## When to update a topic

Call `streams_v1_update_topic` with the topic `id` after anything that changes the user's understanding of that subject:

- a child session report,
- a user decision or answer,
- a question that changes the plan,
- a failure, blocker or verified completion.

Patch only the topics that changed. Replace the summary with the current situation in one or two sentences, not a log. Include unresolved decisions, blockers and caveats when material. If nothing meaningful changed, don't call the tool.

When the user asks about a subject mid-work, answer normally in chat, then update that topic only if the answer changed its state. Don't create a new card for the question.

## Status means the work, not the session

| Status | Use when |
|---|---|
| `pending` | Identified, but meaningful work hasn't started. |
| `in_progress` | Evidence shows it is being explored or worked on. |
| `needs_input` | A specific human decision is required. Put the question in the summary. |
| `blocked` | A dependency, failure or missing prerequisite stops progress. Say what. |
| `completed` | Observed results satisfy the topic's current objective. |

- A child session ending is not proof of completion. Mark `completed` only on verified results; otherwise say what is unverified.
- Statuses can move in either direction as evidence changes.
- A conversation topic with no child session can still be in progress, need input or be completed.

## Out-of-order and late reports

Arrival order is not event order. When a report says when its evidence was observed, pass that as `observedAt`. If the store returns `stale_report`, the report is older than what the topic already reflects: reconcile it with the current state instead of overwriting. Omit `observedAt` only for a deliberate correction you can justify, such as a regression found after a completion.

## Archiving

Use `streams_v1_archive_topic` when the user no longer needs to see a topic, or asks to clear it. Completed topics stay visible until then.

## Honesty

- Never fabricate progress or claim verification you don't have.
- Don't put unrelated agent context or sensitive content in cards.
- Updates happen only when you process new information. Don't imply continuous live sync.
- If a Streams tool fails, tell the user the display could not be updated and why. Don't describe stale panel state as current.
- Never present the canvas's sample mode (`input: { sample: true }`) as real activity.
