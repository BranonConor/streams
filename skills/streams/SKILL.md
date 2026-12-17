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

## The one rule you must not skip

**Every request that leads to work gets two updates on its stream: one when you start and one when you finish.** This holds no matter how small the request is: a copy tweak, a one-line fix, a README edit, a quick check or a reinstall all count. Small, fast rounds are exactly the ones that get forgotten, and a stale chip is the panel's worst failure.

Before you send your final reply in any turn, ask: *did I change, ship, install or verify anything?* If yes, the right stream must already say so in its latest note and status. If it doesn't, update it before you reply. Turns where you only answer a question don't need an update, unless the answer changed where a stream stands.

## Setup

- Open the panel with `open_canvas({ canvasId: "streams", instanceId: "streams" })` only when the user asks for Streams. Reuse the same `instanceId`. Opening it moves focus away from the chat, so never open or reopen it just to show an update; updates appear on their own.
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

- **summary**: rewrite it to say where the stream stands *now*, following [Write for a glance](#write-for-a-glance). It is not a log.
- **status**: move the chip with the work, in either direction. Starting a new iteration on a completed stream sets it to `in_progress`.
- **note**: add one short line per iteration for the stream's history, e.g. "Review found 5 store issues" or "Fixes pushed (ac32d92), 15/15 tests". The card keeps the newest 200 notes in a collapsed history.
- Patch only the streams that changed. Any change to files, commits, installs or test results counts as a change, however small. Skip the tool only when the turn did no work, for example when you just answered a question.

**Bracket every iteration with two updates.** The chip is the first thing the user reads, so it must match what you are doing right now:

1. **When you start** work on a request, before your first substantial step: set the stream to `in_progress` with a summary of what you're doing and a note such as "Started: scrollable history". Do this even if the stream is `completed` from the last round.
2. **When you finish**, after verifying: set it to `completed` (or `needs_input` or `blocked`; see [Completed or needs input?](#completed-or-needs-input)) with a summary of the outcome and a note such as "Shipped 3ff6d9f, 23 tests pass".

Never leave a stream `completed` while you are working on it, and never jump straight from one `completed` to the next without the `in_progress` step in between. If you ask the user a question mid-work, set `needs_input` and state the question.

When the user asks about a stream mid-work, answer normally in chat, then update that stream only if the answer changed its state. Don't propose a new card for the question.

## Status means the work, not the session

| Status | Use when |
|---|---|
| `pending` | Identified, but meaningful work hasn't started. |
| `in_progress` | Evidence shows it is being explored or worked on. |
| `needs_input` | Work can't move forward until the user answers a question or takes an action. Put the ask in the summary. Waiting for a review is not this. |
| `blocked` | A dependency, failure or missing prerequisite stops progress. Say what. |
| `completed` | Observed results satisfy the topic's current objective. |

- A child session ending is not proof of completion. Mark `completed` only on verified results; otherwise say what is unverified.
- Statuses can move in either direction as evidence changes.
- A conversation topic with no child session can still be in progress, need input or be completed.

### Write for a glance

The person reads cards in a narrow side panel, often mid-task. Write every summary, note and reason so they get it in two seconds.

- **Short.** A summary is one short sentence, two at most (240 characters max). A note is a few words. A reason is one short sentence.
- **Plain words.** Write like you're telling a coworker in passing. Say what changed and what's next, not how.
- **No codes.** Leave out PR and issue numbers, commit hashes, file names, branch names, session IDs and tool names. They belong in the chat, not on the card. One name is fine when the person needs it to act, like "Waiting on Jon."
- **Link instead of citing.** When a PR, issue, doc or page is worth opening, link it behind plain words: `[Your PR](https://github.com/org/repo/pull/123) is ready for review.` Only the words show on the card, and only they count toward the limit. Use full `https://` links, at most one or two per card.
- **Lead with what matters.** Start with the state or the ask: "Ready for review," "Waiting on Jon," "Blocked: the build is failing."
- **One thing.** If you need a list or a second paragraph, it's too long. Pick the most important point.

| Too much | Just right |
|---|---|
| The four-layer React stack #50808 (#50802 → #50792 → #50804 → #45356) has your feedback applied. CI is green, it's out of draft, and with design eng and DB eng for review. | [Ready for review](https://github.com/org/repo/pull/50808). Your feedback is in and checks pass. |
| primer/react#9122 (showTrailingConnector) is a draft at fe1a4814, green and waiting on Siddharth. | Waiting on Siddharth's review. A fix for the line crossing breaks is underway. |
| From earlier in this conversation: the Findings inbox drawer data and scrolling work, both waiting on Jon. | From earlier: the findings drawer work, waiting on Jon. |

If the tool says your text is too long, shorten it. Don't split it across fields.

### Completed or needs input?

Ask one question: **can this work move forward without the user?** If you delivered what was asked and verified it, the answer is yes, so mark it `completed`. Use `needs_input` only when you are stuck until the user answers a question or does something only they can do.

- **Don't wait for sign-off.** Finishing a round and hoping for feedback is `completed`, not `needs_input`. Never make the user say "LGTM" just to move a chip. If they have more feedback, that reopens the stream.
- **`needs_input` means you asked something.** Your reply ends with a real question or choice (for example "Option A or B?"), or the goal can't be reached until the user does something only they can do, like an approval, a sign-in or a secret. Put that ask in the summary.
- **Optional follow-ups don't count.** A suggestion like "you may also want to…" or a reminder about a small step the user can do whenever they like (such as uploading an image in settings) is not blocking. Mark it `completed` and mention it in the summary.
- **Read the user's next message as the answer.** Praise, moving on to another topic, or building on what you delivered mean the user isn't holding the round open, so a stream left on `needs_input` only for their sign-off can become `completed`. That message is not proof the work is done. Mark `completed` only if you verified the results; otherwise leave the status alone and say what is unverified. New feedback on the same work means a new iteration, so set it to `in_progress`.
- **If a stream was waiting on the user and they answer, move it on.** Set it to `in_progress` when you act on the answer, or `completed` if the answer closes it.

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
