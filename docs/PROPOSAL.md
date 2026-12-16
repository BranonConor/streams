# Streams / Product & engineering proposal
**Many streams. One clear view.**  
First experimental host: GitHub Copilot app.

## 1. Problem
A user manages concurrent work by talking to a single high-level orchestrator. The orchestrator delegates to child sessions, receives updates at unpredictable times, and answers questions about multiple subjects. A chronological transcript interleaves workstream reports, questions, answers, and decisions. The user must mentally reconstruct which subject each message concerns and what the current state of that subject actually is.

Agentic work is parallel and asynchronous; chat is linear.

## 2. Hypothesis
An agent-maintained, persistent semantic view of conversational topics improves comprehension and reduces the need to repeatedly ask for status. Topics are a second representation of the conversation, not a replacement for its transcript.

The central primitive is a **topic**: a stable subject with a concise, evolving summary and semantic status. A topic may reflect a workstream or an ongoing discussion; it is not inherently an agent, task, message, or thread. Several child sessions can inform a topic, and one session may inform several topics. A topic persists after a child session ends.

## 3. V1 objective
Develop a personal Streams canvas in the Copilot desktop app and companion skill/instructions for the user's one pinned top-level orchestrator. Keep the normal chat and existing child session management intact. The canvas presents independently evolving topic cards.

The observer should be able to glance at the canvas while work is underway and understand:
1. What are we currently discussing or working on?
2. What is the latest meaningful state of each topic?
3. Which topics need my involvement?
4. What is finished, blocked, or still underway?

This is not a separate agent harness, a replacement chat client, a kanban project management system, or a new orchestrator.

## 4. Experience flow
1. In a top-level orchestration session, open Streams.
2. User gives an objective. With the existing orchestration mechanism, the orchestrator decomposes or discusses the work.
3. The orchestrator creates meaningful topics with stable IDs and delegates work when appropriate.
4. As it processes real child-session reports, user questions, or decisions, it updates the relevant topics in place.
5. The user continues speaking naturally in the top-level conversation (e.g. “Are the existing sessions preserved?”). The orchestrator answers normally and updates the authentication topic when useful, rather than creating a new card for that question.
6. Topics remain visible and keep their positions even if their child reports arrive out of order.
7. Completed topics stay visible until archived or explicitly removed from the active view.

V1 topic cards are primarily a read surface. Expansion for full summary is useful if supported; editing, composing messages within a topic, and routing directly to a child session are future experiments. The user still talks to one orchestrator.

## 5. Architecture
Use the Copilot app's documented custom canvas mechanism and instructions/skills. Start from /create-canvas; the root session can use /orchestrate for delegation. Keep both the semantic decisions and knowledge of child progress with the existing orchestrator. The canvas only validates/persists/renders the state supplied through supported capabilities.

```text
Human <--> existing orchestrator <--> existing child sessions
                 |
           topic capabilities
                 |
        local topic storage
                 |
       Streams canvas (view)
```

Suggested separation:
- Extension: canvas UI, local state persistence, domain validation and agent-callable capabilities.
- Companion skill: tells the orchestrator when to create, update, list and archive topics.
- Host adapter: handles app-specific extension APIs, state location and available UI. Keep the topic types and policy independent of Copilot APIs to support future adapters.

Do not assume a global background event subscription or access to arbitrary child transcripts. V1 updates happen **when the orchestrator has processed new information and calls a supported capability**. If child reports are not delivered until the parent session resumes, show last update time honestly; do not simulate live progress. Verify whether an existing pinned chat supports child orchestration and canvas tools; if not, use a pinned top-level agent session supported by the app.

## 6. Suggested state contract
Names below are implementation proposals, not claims about actual SDK signatures. Verify platform capabilities before choosing exact entry points and registration methods.

```ts
type TopicStatus =
  | "pending"
  | "in_progress"
  | "needs_input"
  | "blocked"
  | "completed";

type Topic = {
  id: string;           // immutable, generated at creation
  title: string;        // stable subject, e.g. “Authentication”
  summary: string;      // concise current understanding, not a log
  status: TopicStatus;
  sessionIds: string[]; // optional associations; empty if not available
  createdAt: string;    // ISO timestamp, managed by store
  updatedAt: string;    // ISO timestamp, last material change
  archived?: boolean;
};

type TopicStore = {
  schemaVersion: 1;
  orchestratorSessionId: string;
  topics: Topic[];
};
```

If the platform does not expose a session identifier to the extension, use a supported session-scoped artifact or an explicit locally selected workspace ID. Never silently mix unrelated conversations. Do not require child session IDs if the host cannot expose them.

Suggested capabilities:
- list_topics(): current active topics, stable creation order.
- create_topic({title, summary, status?, sessionIds?}): returns stable ID; validates required fields.
- update_topic({id, title?, summary?, status?, sessionIds?}): patch existing topic by ID, not append.
- archive_topic({id}): hide from active view without silently deleting history.

Only the store generates IDs/timestamps. Validate enums, reject unknown IDs, reject empty titles/summaries, and handle missing state gracefully. Keep writes serialized or atomic. No-op updates should not advance updatedAt. Persist before reporting successful mutation; render from successfully persisted state. Return clear errors so the orchestrator can recover. Avoid destructive overwrites, duplicate topics, and accidental cross-session state. No remote DB or additional service for V1.

## 7. Semantic status policy
- **Pending:** identified but meaningful work has not begun.
- **In progress:** being explored or worked on, based on evidence.
- **Needs input:** a specific human decision or clarification is required. State the question explicitly in the summary.
- **Blocked:** progress is prevented by a dependency, failure, or missing prerequisite; explain what.
- **Completed:** the topic's current objective is satisfied, based on observed results. Do not infer completion from child-session termination alone.

Statuses can change in either direction as new evidence emerges. Do not claim verification without evidence. A conversation topic with no child session may still be in progress, need input or become complete.

## 8. Companion skill behavior
- Maintain Streams as a derived view, never the sole record of work.
- Read existing topics before creating new ones; reuse the stable ID when the same subject reappears.
- Create a topic only for a distinct, durable subject that the user benefits from tracking.
- Keep titles short; summarize the current situation in one or two sentences. Include unresolved decisions, blockers, and caveats when material.
- After meaningful workstream reports, human decisions, questions that materially change understanding, failures, or verified completions, patch only the relevant topics.
- Do not turn every chat message, tool call, or minor update into a topic.
- Never fabricate progress or treat a late historical report as proof that a newer state regressed. Reconcile contradictions explicitly; arrival order is not necessarily event order.
- Use session references only when actually available. Do not disclose unrelated agent context or sensitive content in cards.
- Avoid repetitive updates, filler, and unsolicited task expansion. Continue the user's normal conversation.
- If a tool fails or the canvas is unavailable, report that the display could not be updated; do not misrepresent stale state.

## 9. UI requirements
See brand/GUIDELINES.md, brand/brand-board.png, and the palette and logo files.

Side panel: a compact branded header (“Streams”), count of current topics if useful, single-column cards in stable order. Each card has title, textual status label, concise summary, and last updated time. Optionally show child references and expandable details. Empty state: “Topics will appear as this conversation develops.”

Use native host components where they provide accessibility and predictable behavior. Maintain contrast, keyboard accessibility and readable text in light and dark modes. Keep the view useful at compact side-panel widths; don't treat cards as purely decorative. Don't auto-scroll or move other cards on updates. No percentage completion counters without grounded data.

## 10. Acceptance tests
| Test | Expected result |
|---|---|
| Launch extension | Opens in supported Copilot canvas surface with empty state or correct persisted session data |
| Create three topics from one root | Three stable cards, each with distinct ID |
| B reports before A | B updates independently, A and C retain content and order |
| Discuss A while B works | Question is handled by orchestrator; A updates if meaningfully changed |
| Same subject returns | Existing A card updated, no duplicate |
| A child ends without verified outcome | Topic does not falsely claim completed |
| Explicit blocker / user question | Correct status and actionable summary |
| Reopen canvas / restart as supported | Correct local state reloaded |
| Switch unrelated session | No leak/mixing of topics; isolation or explicit selection |
| No-op / invalid update | No spurious timestamp / clear validation error |
| Late or contradictory report | State reconciled, not overwritten merely by arrival |
| Canvas/tool unavailable | No false claim of update; visible stale-state caveat if feasible |
| Compact width, both host themes | Cards readable, no clipping, accessible status text |

Use mocked/fixture streams to validate deterministic state mutations and out-of-order cases, then conduct one actual live dogfood run with a root and three delegated workstreams. Clearly separate fixture data from live status. Document actual capabilities verified, platform blockers, and fallback decisions.

## 11. Success evaluation
Use Streams in normal orchestrator-driven work for a week. Keep lightweight notes: how frequently the user asks “what’s the status?”, loses track of a workstream, or misses an action needed; whether the summaries remain accurate; and whether maintenance tool calls are excessive. Compare against normal chronological chat experiences, without claiming causal benefits from uncontrolled observations. The key outcome is confidence in the semantic state, not number of cards.

## 12. Future possibilities (not V1)
Addressable topic mentions and scoped questions; per-topic historical deltas and links to source evidence; explicit relations/dependencies; topic-scoped context retrieval; cross-host protocol/adapters; optional supported event subscriptions. Do not implement these before verifying the basic experience.

## 13. Platform references
- [Creating and working with Copilot canvases](https://docs.github.com/en/copilot/how-tos/github-copilot-app/working-with-canvas-extensions)
- [Built-in skills, including create-canvas and orchestrate](https://docs.github.com/en/copilot/reference/github-copilot-app-reference/built-in-skills)
- [Customizing the Copilot app](https://docs.github.com/en/copilot/how-tos/github-copilot-app/customize-github-copilot-app)
- [Working with agent sessions](https://docs.github.com/en/copilot/how-tos/github-copilot-app/agent-sessions)
- [Packaging customizations as plugins](https://docs.github.com/en/copilot/concepts/customizations/plugins)

Docs describe user-scope canvases under ~/.copilot/extensions and repository-scope under .github/extensions; use a personal install first. The canvas builder may generate package metadata, an extension entry, and artifacts using its supported conventions. Rely on the installed app and current documentation, not guessed SDK methods. A skill can be packaged with the canvas if supported; if not, initially use explicit session instructions reflecting the same policy.
