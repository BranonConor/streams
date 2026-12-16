# streams

**Many streams. One clear view.**

Streams is a living view of the topics that emerge in long-running AI conversations. It helps you follow concurrent work, decisions and open questions without reconstructing their meaning from chat history.

When one orchestrator talks to you and delegates to several child sessions, the transcript interleaves everything. Streams keeps a calm side panel of topic cards beside it: each subject, its current state, and what needs you. The transcript stays the record of work; Streams is the view you glance at.

*A HappyMachines experiment. Streams for GitHub Copilot is the first host.*

![Streams panel](docs/panel-light.png)

![Streams brand board](brand/brand-board.png)

## What's in V1

- **A canvas** for the GitHub Copilot app: a read-only, single-column list of topic cards with title, status in text, a short summary, last update, and linked session IDs. Cards update in place and never reorder. Follows the app's light and dark themes and works at narrow panel widths.
- **Four agent tools**: `streams_list_topics`, `streams_create_topic`, `streams_update_topic`, `streams_archive_topic`.
- **A companion skill** (`skills/streams/SKILL.md`) that tells the orchestrator when to create, update and archive topics, and what each status means.
- **A host-independent store** (`extension/src/store.mjs`) with validation, atomic writes, serialized mutations and session isolation. It has no Copilot dependency.

Statuses: `pending`, `in_progress`, `needs_input`, `blocked`, `completed`.

## Install

Requires the GitHub Copilot app, plus Node 22+ to run the tests.

```sh
git clone https://github.com/BranonConor/streams.git
cd streams
npm run install:user   # copies into ~/.copilot/extensions and ~/.copilot/skills
# or: npm run install:link   to symlink while developing
```

Then reload extensions in the app (or start a new session). `COPILOT_HOME` is respected if set.

## Use

In a top-level session where you orchestrate work, say something like *"Open Streams and track these workstreams."* The orchestrator opens the panel and curates topics as it delegates, hears back from children, and answers your questions.

To open it directly, or preview with sample data:

```text
open_canvas({ canvasId: "streams", instanceId: "streams" })
open_canvas({ canvasId: "streams", instanceId: "streams-sample", input: { sample: true } })
```

Sample mode is labelled "Sample data. Not live activity." and never touches real state.

## How it behaves

- **Per-conversation state.** Topics are stored in the session's own folder (`<session>/streams/topics.json`) and tagged with its session ID. A file from another session is refused, not shown.
- **Few, long-lived streams.** The skill and tool descriptions steer the agent to keep one stream per line of work (e.g. Build, Testing) and update it each iteration, reopening completed streams instead of creating new ones. Creating a topic echoes the other active streams back as a reminder.
- **Iteration history.** Each update can add a one-line `note`; status changes are recorded too. Cards show the newest 20 in a collapsed History.
- **No duplicates.** Creating a topic whose title matches an active one (ignoring case and punctuation) fails and returns the existing topic so the agent updates it instead.
- **Honest timestamps.** `updatedAt` only moves on a real change. A no-op update writes nothing.
- **Out-of-order reports.** If an update carries an `observedAt` older than the topic's latest evidence, it is rejected as `stale_report`, so a late message can't roll back newer understanding. Omitting `observedAt` allows a deliberate correction.
- **Persist, then render.** A mutation only succeeds after it is on disk; the panel renders that saved state, pushed over Server-Sent Events.
- **Clear errors.** Failures return a code (`invalid_input`, `invalid_status`, `unknown_topic`, `duplicate_topic`, `stale_report`, `session_mismatch`, `corrupt_state`) and say the display was not updated.

## Verified platform behavior

Checked against the Copilot app's bundled SDK docs and in a live app session:

- Canvases and tools are declared in `extension.json` and registered with `joinSession` from `@microsoft/copilot-sdk/extension`. The canvas icon must be a PNG.
- The panel is a loopback HTTP page with no privileged bridge to the app, so it is read-only and talks only to its own server.
- Tool calls receive the calling session's ID, which is how state stays isolated per conversation.
- **Updates happen only when the orchestrator processes new information and calls a tool.** Child reports reach the panel when the root receives them, not continuously. Each card shows its last update time rather than implying live progress.
- The companion skill is installed as a user-scope skill (`~/.copilot/skills/streams`) alongside the extension, since extensions that start on demand can't contribute skills.

Not yet verified: a full live run with a root and three concurrent child workstreams.

## Develop

```sh
npm test   # deterministic store tests with fixture data
```

```
extension/            the Copilot extension (installed to ~/.copilot/extensions/streams)
  extension.json      canvas and tool declarations
  extension.mjs       host wiring
  src/store.mjs       portable domain store
  src/host.mjs        Copilot storage adapter
  src/server.mjs      loopback panel server
  ui/                 panel HTML, CSS, JS and brand assets
  fixtures/           sample topics (never shown as live)
skills/streams/       companion skill for the orchestrator
brand/                logos, brand board, guidelines, tokens
docs/                 product proposal and original build prompt
test/                 store tests
```

## Not in V1

No billing, login, database, custom orchestration, per-topic chats, knowledge graph, analytics, direct agent event hooks or cross-host adapters. See `docs/PROPOSAL.md` for future ideas.

## License

Code is MIT licensed. The Streams name, logos and brand assets belong to HappyMachines and are not covered by the code license. Typefaces (Cormorant Garamond, Manrope) are not redistributed; the UI falls back to system fonts.
