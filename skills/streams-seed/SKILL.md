---
name: streams-seed
description: >-
  One-time bootstrap of the Streams panel from a conversation's existing
  history. Use when Streams is opened in a session that already has prior
  work but the panel is empty, or when the user asks to seed, backfill or
  start Streams from what has happened so far, including when the panel's
  Seed button sends "Seed the Streams panel from this conversation". Proposes the ongoing
  workstreams it finds so the user approves them on the panel.
---

# Seeding Streams

When Streams is added to a conversation that already has a long history, the panel starts empty even though real work is underway. Seeding reads that history once and proposes the lines of work that are still ongoing, so the user starts from an accurate picture instead of a blank panel. After seeding, follow the `streams` skill for everything else.

## When to seed

The empty panel has a **Seed from this conversation** button. Clicking it sends this session a message asking you to seed; treat that as the user's request.

- Call `streams_list_topics` with `includeArchived: true` first.
- Seed only when it returns **no topics at all** (no active, proposed or archived streams) and the conversation has meaningful prior work. Seeding is one-time: once any stream exists, keep it current with the `streams` skill instead.
- If the user explicitly asks to seed again, you may propose streams for ongoing work that isn't already covered. Never duplicate an existing stream.
- A new conversation with no history has nothing to seed. Leave the empty state alone.

## Finding the streams

Read back through the conversation, including child session reports and checkpoints, and group the work into **2-4 long-lived lines of work**. Use the same grain as the `streams` skill: "Build", "Testing", "Release", not individual iterations like "Fix review findings".

- Include work that is **ongoing**: in progress, waiting on the user, blocked, queued, or recently finished and likely to continue.
- Leave out work that finished long ago and is unlikely to come back. Mention it in chat if useful, but don't add it to the panel.
- Merge related requests into one stream. Fewer, broader streams beat a complete inventory.
- Base each status on evidence in the history, not on how long ago it was discussed. If you can't tell whether something is still running, use `pending` and say so in the summary.

## Proposing them

For each stream, call `streams_propose_topic` with:

- `title`: broad and stable.
- `summary`: where it stands now, in one short sentence of plain words, like "Ready for review" or "Waiting on Jon." No PR numbers, hashes, file names or session IDs; link a PR or doc behind plain words instead, like `[Your PR](https://…) is ready for review`. For `needs_input` state the question; for `blocked` state what blocks it. Follow "Write for a glance" in the `streams` skill.
- `status`: the evidence-based status. It takes effect once the user approves.
- `sessionIds`: child sessions that inform it, only when actually known.
- `reason`: start with "From earlier:" and name the work in a few plain words, like "From earlier: the findings drawer work."

Seeding is the one time several proposals may wait at once. Propose them all in one pass, then tell the user briefly in chat, for example: "I've proposed 3 streams from our earlier work on the panel: **Build**, **Testing** and **Docs**. Approve the ones that fit." The panel has an Approve all button.

Don't wait for approval. Keep working, and before your next update call `streams_list_topics` to see which were approved or declined. Treat a declined seed the same as any declined proposal: fold that work into an existing stream and don't propose it again unless asked.

## Honesty

- Seed from what actually happened in this conversation. Don't infer work that was never discussed.
- Don't mark anything `completed` unless the history shows it finished and verified.
- If the history is too thin or ambiguous to group confidently, propose fewer streams and say what you left out.
