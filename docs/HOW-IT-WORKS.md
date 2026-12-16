# How Streams works

This page is for people who want to understand or change Streams. To install and use it, see the [README](../README.md).

## The short version

Streams has three parts:

1. **A canvas extension** (`extension/`). It draws the side panel and gives Copilot four tools for managing cards.
2. **Two skills** (`skills/streams` and `skills/streams-seed`). These are written instructions that tell Copilot when to suggest, update and archive cards, and how to seed cards from an existing chat.
3. **A small store** (`extension/src/store.mjs`). It saves each chat's cards to a file, checks every change, and refuses anything invalid. It doesn't depend on Copilot at all.

Copilot calls the tools, the store saves the change, and the panel shows the saved result.

## Agent tools

- `streams_list_topics`: see the current cards.
- `streams_propose_topic`: suggest a new card. You approve or decline it on the panel.
- `streams_update_topic`: change a card's status or summary, and add a line to its history.
- `streams_archive_topic`: archive a card that's no longer relevant.

Only you can approve a suggestion, rename, restore or delete a card. Those actions exist only on the panel.

Opening the panel directly, or with sample data:

```text
open_canvas({ canvasId: "streams", instanceId: "streams" })
open_canvas({ canvasId: "streams", instanceId: "streams-sample", input: { sample: true } })
```

Sample mode is labelled "Sample data. Not live activity." and never touches real cards.

## What's included

- **A canvas** for the GitHub Copilot app: a single-column list of stream cards with title, status chip (icon plus text), a short summary (which may contain links), last update and a collapsed history. A small status dot sits beside each title. Cards update in place and never reorder. Active and Archived tabs keep a long archive from burying current work. Works at narrow panel widths.
- **You approve new streams.** The agent can only *propose* a stream, with a reason. Proposals appear under "Awaiting your approval" with Approve and Decline buttons. Approved ones become normal streams; declined ones are archived and marked so the agent sees your answer.
- **Card menu**: rename, archive, restore and delete (with a confirmation), usable from the keyboard. These are panel-only; the agent has no tool to delete streams or approve its own proposals.
- **Display settings**: System, Light or Dark theme, and a switch for the flowing currents. Saved per user in `~/.copilot/extensions/streams/artifacts/preferences.json` and kept across reinstalls.
- **Flowing currents**: a quiet WebGL glow, echoing the three lines of the Streams mark, drifts around two opposite corners of a live card. The corners, direction and rhythm come from the stream's id, so each card keeps its own look. It runs at 30 fps only while something is moving, stops when the panel is hidden, and shows a still frame when the system asks for reduced motion.
- **What moves, and why.** Motion means "something is happening here", so only live states move:

  | State | Dot | Current |
  |---|---|---|
  | In progress | Teal, slow breathing glow | Teal |
  | Needs input | Amber, faster breathing glow | Amber, so it's clear the card wants you |
  | Blocked | Terracotta, still | None. The work isn't moving, and the chip already says so |
  | Pending | Hollow ring | None. Nothing has started |
  | Completed | Sage, still | None. Settled work should go quiet |
  | Proposed | Hollow accent ring | None, until you approve it |
  | Archived | Muted, still | None |
- **Four agent tools**: `streams_list_topics`, `streams_propose_topic`, `streams_update_topic`, `streams_archive_topic`.
- **A companion skill** (`skills/streams/SKILL.md`) that tells the orchestrator when to create, update and archive topics, and what each status means.
- **A seed skill** (`skills/streams-seed/SKILL.md`) for a one-time bootstrap: when Streams is opened in a conversation that already has history, the agent proposes the 2-4 ongoing workstreams it finds, and you approve them (one by one or with Approve all). The empty panel has a **Seed from this conversation** button that asks the agent to do this.
- **A host-independent store** (`extension/src/store.mjs`) with validation, atomic writes, serialized mutations and session isolation. It has no Copilot dependency.

Statuses: `pending`, `in_progress`, `needs_input`, `blocked`, `completed`.

## How it behaves

- **Per-conversation state.** Topics are stored in the session's own folder (`<session>/streams/topics.json`) and tagged with its session ID. A file from another session is refused, not shown.
- **Few, long-lived streams.** The skill and tool descriptions steer the agent to keep one stream per line of work (e.g. Build, Testing) and update it each iteration, reopening completed streams instead of creating new ones. Proposing a stream echoes the other active streams back as a reminder.
- **Iteration history.** Each update can add a one-line `note`; status changes are recorded too. Cards keep the newest 200 in a collapsed History that scrolls and loads older entries as you go.
- **No duplicates.** Proposing a stream whose title matches an active stream or pending proposal (ignoring case and punctuation) fails and returns the existing one so the agent updates it instead.
- **Update nudge.** Hooks watch each round (one user message and the agent's work on it). If the agent edited or created files, or ran `git commit`/`git push`, without calling a `streams_*` write tool, and the chat has streams, the `onAgentStop` hook asks it once to update the right stream or reply "no stream change". Reading files and other commands never count as work. Hooks need a running process, so the declarations live in `declarations.json` rather than an `extension.json` activation manifest, and Streams starts with every chat.
- **Honest timestamps.** `updatedAt` only moves on a real change. A no-op update writes nothing.
- **Out-of-order reports.** If an update carries an `observedAt` older than the topic's latest evidence, it is rejected as `stale_report`, so a late message can't roll back newer understanding. Omitting `observedAt` allows a deliberate correction.
- **Persist, then render.** A mutation only succeeds after it is on disk; the panel renders that saved state, pushed over Server-Sent Events.
- **Clear errors.** Failures return a code (`invalid_input`, `invalid_status`, `unknown_topic`, `duplicate_topic`, `stale_report`, `session_mismatch`, `corrupt_state`, `not_proposed`) and say the display was not updated.

## Notes on the Copilot app

Checked against the Copilot app's bundled SDK docs and in a live app session:

- Canvases and tools are declared in `declarations.json` and registered with `joinSession` from `@microsoft/copilot-sdk/extension`. The canvas icon must be a PNG.
- The panel is a loopback HTTP page with no privileged bridge to the app; it talks only to its own server. Because any local web page can reach a loopback port, the panel's write endpoints only accept JSON requests from the panel's own origin carrying a secret token issued to that page. Sample panels are read-only.
- After `extensions_reload` with changed tool declarations, the first call to a tool whose description changed can fail with "did not register its advertised contribution … with matching metadata". The app appears to compare against its cached copy of the old manifest. Nothing is saved by the failed call, and retrying (or starting a new session) works.
- Tool calls receive the calling session's ID, which is how state stays isolated per conversation.
- **Updates happen only when the orchestrator processes new information and calls a tool.** Child reports reach the panel when the root receives them, not continuously. Each card shows its last update time rather than implying live progress.
- The companion skill is installed as a user-scope skill (`~/.copilot/skills/streams` and `~/.copilot/skills/streams-seed`) alongside the extension, since extensions can't contribute skills.

Verified live: a root session with three concurrent child reviews, whose out-of-order reports updated their cards in place.

## Develop

```sh
npm test   # deterministic store tests with fixture data
```

```
extension/            the Copilot extension (installed to ~/.copilot/extensions/streams)
  declarations.json   canvas and tool declarations
  extension.mjs       host wiring
  src/store.mjs       portable domain store
  src/host.mjs        Copilot storage adapter
  src/server.mjs      loopback panel server
  src/nudge.mjs       reminds the agent when it forgets to update a stream
  ui/                 panel HTML, CSS, JS, WebGL currents and brand assets
  fixtures/           sample topics (never shown as live)
skills/streams/       companion skill for the orchestrator
skills/streams-seed/  one-time seeding from conversation history
brand/                logos, brand board, guidelines, tokens
docs/                 product proposal and original build prompt
test/                 store and panel-server tests
```

## Not included yet

No billing, login, database, custom orchestration, per-topic chats, knowledge graph, analytics, direct agent event hooks or cross-host adapters. See `docs/PROPOSAL.md` for future ideas.
