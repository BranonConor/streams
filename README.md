# Streams

**Many streams. One clear view.**

Streams gives a top-level orchestrator a read-only side panel for the subjects it is tracking: work in progress, decisions, blockers, and completed work. The transcript remains the record; the panel shows the latest meaningful state of each topic without reordering cards. Streams is an independent HappyMachines experiment. The GitHub Copilot app is its first host.

## Set up

Clone this repository and open it as a local project in a GitHub Copilot app that supports project canvas extensions. Trust the repository and allow project extensions if prompted, then start a session or reload extensions. The app discovers `.github/extensions/streams-v1` and the companion project skill `.github/skills/streams-v1`; there is no build, dependency install, or global configuration change.

For optional personal use across repositories, you can copy those two `streams-v1` directories to `extensions/streams-v1` and `skills/streams-v1`, respectively, under `$COPILOT_HOME` (default `~/.copilot`). Use new destinations rather than overwriting an existing installation. Reload extensions and start a new conversation to discover the skill. Use one installation scope per session.

## Use

In a supported top-level session, say **“Use the Streams V1 skill and open the Streams V1 panel to track these workstreams.”** This extension uses `streams-v1` as its canvas ID and `streams_v1_*` for its four topic tools to avoid mixing state with the app's own Streams. The orchestrator lists topics before creating one, updates it in place when evidence changes, and archives it only when it no longer needs to be visible.

To preview the design without writing any conversation state, ask for the **Streams V1 sample panel** (`open_canvas` with `canvasId: "streams-v1"`, a new `instanceId`, and `input: { sample: true }`). The panel labels the bundled example topics as sample data.

- **Local state:** the app's persistent session workspace stores `files/streams-v1/topics.json`. Reopening the panel reads that same session's state. A session without a persistent workspace cannot use live topics. The extension does not import earlier personal installs or the app's own Streams data.
- **Meaningful changes only:** statuses are Pending, In progress, Needs input, Blocked, and Completed. No-op patches leave timestamps unchanged; reports with an `observedAt` older than the latest recorded evidence are rejected.
- **Not a background monitor:** the panel changes after the orchestrator receives evidence and successfully calls a topic tool. It does not subscribe to child sessions, read their transcripts, or infer completion from a session ending. It uses a read-only loopback renderer; there is no external service.

## Develop

Run `npm test` with Node 22+ for deterministic topic and loopback renderer tests. The [product proposal](docs/PROPOSAL.md) describes the design and V1 scope. The three-concurrent-child dogfood requires separate approval and is not part of the fixture checks.

Verified in a local Copilot app project session: dormant discovery, canvas opening, invalid input rejection, and the topic list tool. The labelled sample renderer was also checked in Chromium at 280 px in dark mode and 480 px in light mode.

## License

Code is [MIT licensed](LICENSE). The Streams name, logos, and [brand assets](brand/GUIDELINES.md) belong to HappyMachines and are not covered by the code license. Fonts are not redistributed.
