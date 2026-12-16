---
name: streams
description: >-
  Curate the Streams side panel while orchestrating concurrent work. Use in a
  top-level orchestrator session when the user opens Streams, asks to track
  topics or workstreams, or delegates parallel work to child sessions. Teaches
  when to propose, update and archive topics with the streams_* tools so the
  panel stays an accurate, calm view of what is happening.
---

# Streams

Streams is a derived, read-only view of the subjects this conversation is tracking. The transcript and child sessions remain the record of work; Streams is the summary the user glances at. Keep it accurate, quiet and current.

## Setup

- Open the panel with `open_canvas({ canvasId: "streams", instanceId: "streams" })` when the user asks for Streams or when you start orchestrating parallel work. Reuse the same `instanceId`.
- Call `streams_list_topics` before creating anything, and again whenever you are unsure what already exists.
- If the panel has no streams at all but the conversation already has prior work, seed it once with the `streams-seed` skill.

## Streams are long-lived lines of work

A stream is a broad line of work that lasts the whole conversation, not a single task or iteration. Most conversations need only **two to four** streams, for example "Build" and "Testing" for a feature, plus a stream for a separate discussion if one comes up. Default to updating an existing stream. Treat proposing a new one as the exception.

**Group iterations into one stream.** Each of these continues the stream it belongs to. None of them is a new stream:

- a follow-up request, refinement or change of direction,
- a review of the work, and fixing what it found,
- a revert, redo, retry or rerun,
- publishing, pushing, installing or releasing the work,
- a child session doing the next step of that work.

For example, "build the feature", "review it", "fix the findings", "revert the other branch" and "push the fixes" are five iterations of one **Build** stream. "Run it for real" and later "retest after the fixes" are two iterations of one **Testing** stream.

**Reopen instead of recreating.** When work resumes on a completed stream, set it back to `in_progress` and update its summary. Don't propose "Build (round 2)".

**You propose; the person decides.** You can't create a stream directly. When the work has clearly moved to a separate line of work, or the person asks for something genuinely new, call `streams_propose_topic` with a `reason` that says in one sentence why this isn't part of an existing stream. The proposal appears on the Streams panel with Approve and Decline buttons.

- Mention it briefly in chat: "I've proposed a new **Pricing** stream on the panel." Don't wait for the answer; keep working, and record progress in the closest existing stream meanwhile.
- Before your next update, call `streams_list_topics` to see what they decided. An approved proposal no longer has `proposed: true` and is a normal stream. A declined one is archived with `declined: true` (visible with `includeArchived`); fold that work into an existing stream and don't propose it again unless they ask.
- You may update a pending proposal's summary as the work takes shape, but don't propose a second stream while one is still waiting. The one exception is seeding with `streams-seed`.
- Ask first: is this a separate line of work the person will want to follow in parallel, for most of the conversation? Propose only if the answer is clearly yes. When unsure, update the closest existing stream. If several child sessions work on parts of the same line of work, they share one stream; list all their `sessionIds`.

- Always call `streams_list_topics` first. A `duplicate_topic` error (also raised for a pending proposal) returns the existing stream; use its `id`.
- Titles name the line of work and stay stable: "Build", "Testing", "Pricing discussion". Never name an iteration: not "Fix review findings" or "Revert main".
- If you notice you've split one line of work across several streams, consolidate: update the stream you keep so it covers the others, then archive the rest.
- The person can also rename, archive, restore or delete streams from the panel. Treat what you find in `streams_list_topics` as their decision; don't recreate a stream they deleted or rename one back.
- Link `sessionIds` only when you actually have the child session IDs.

## Updating a stream as work iterates

Call `streams_update_topic` on the relevant stream after anything that changes the user's understanding of it: a new request, a child report, a review result, a decision or answer, a failure or blocker, or a verified completion.

- **summary**: rewrite it to say where the stream stands *now*, focused on the current iteration, in one or two sentences. Include open decisions, blockers and caveats when material. It is not a log.
- **status**: move the chip with the work, in either direction. Starting a new iteration on a completed stream sets it to `in_progress`.
- **note**: add one short line per iteration for the stream's history, e.g. "Review found 5 store issues" or "Fixes pushed (ac32d92), 15/15 tests". The card keeps the newest 200 notes in a collapsed history.
- Patch only the streams that changed. If nothing meaningful changed, don't call the tool.

**Bracket every iteration with two updates.** The chip is the first thing the user reads, so it must match what you are doing right now:

1. **When you start** work on a request, before your first substantial step: set the stream to `in_progress` with a summary of what you're doing and a note such as "Started: scrollable history". Do this even if the stream is `completed` from the last round.
2. **When you finish**, after verifying: set it to `completed` (or `needs_input`, `blocked`) with a summary of the outcome and a note such as "Shipped 3ff6d9f, 23 tests pass".

Never leave a stream `completed` while you are working on it, and never jump straight from one `completed` to the next without the `in_progress` step in between. If you ask the user a question mid-work, set `needs_input` and state the question.

When the user asks about a stream mid-work, answer normally in chat, then update that stream only if the answer changed its state. Don't propose a new card for the question.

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

Use `streams_archive_topic` when the user no longer needs to see a stream, asks to clear it, or when consolidating duplicates. Completed streams stay visible until then, because new iterations often reopen them.

## Honesty

- Never fabricate progress or claim verification you don't have.
- Don't put unrelated agent context or sensitive content in cards.
- Updates happen only when you process new information. Don't imply continuous live sync.
- If a Streams tool fails, tell the user the display could not be updated and why. Don't describe stale panel state as current.
- Never present the canvas's sample mode (`input: { sample: true }`) as real activity.
