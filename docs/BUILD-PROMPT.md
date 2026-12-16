# Paste into the Copilot app

Use the prompt below in a new top-level Copilot session with the extracted Streams kit available as files. The brand belongs to HappyMachines, independently of the host app.

```text
/create-canvas Build Streams, a personal canvas extension for the GitHub Copilot app.

Read README.md, product/PROPOSAL.md and brand/GUIDELINES.md in the extracted Streams kit before implementing. Use the included logos and design tokens; don't invent a different brand. Streams is an independent HappyMachines experiment with Copilot as its first host.

Purpose: one pinned top-level orchestrator manages concurrent child workstreams and conversations. Streams provides a persistent, always-readable semantic view of the subjects the orchestrator is tracking. It is not a task manager or alternate chat interface.

Build V1 only:
- A quiet, responsive side-panel collection of topic cards, each with stable ID, title, concise summary, status, optional child session IDs, and last meaningful update.
- The statuses are pending, in_progress, needs_input, blocked, completed. Always display a readable textual status.
- Supported agent-callable capabilities to list, create, update in place, and archive topics. Validate and persist local session-isolated state. Keep order stable and avoid duplicate topics.
- Companion skill or session instructions that teach the root orchestrator to curate topic state as it decomposes work, answers user questions, and processes child reports. A status reflects the semantic work, not just a child session lifecycle.
- Preserve the normal transcript and use existing orchestration; no new service, custom agent harness, event subscription assumptions, or topic classification model.
- Use native app capabilities and respect host themes, accessibility, and narrow panel width. The visual identity is calm and minimal, based on the supplied Deepwater / Current / Sage / Riverstone / Mist palette and converging-stream symbol.

Verify the app's supported extension and skill APIs before implementation. If an ideal capability is unsupported, choose the smallest documented fallback and explain it. Prefer user-scope installation for experimentation, provided I authorize any installation or changes outside the working folder. If child updates only reach the root when it runs, accurately display last update instead of promising continuous background synchronization.

Implement and test deterministic state mutation, persistence, error handling, session isolation, and out-of-order reports with fixture data; don't display fixtures as live progress. Then, with my approval, test a real top-level orchestration session with three concurrent child workstreams and verify cards update in place as the root receives their reports. Document verified behavior and any platform limitations.

No billing, login, database service, custom orchestration, per-topic chats, knowledge graph, analytics dashboard, direct agent event hooks, or cross-platform adapter beyond a simple portable domain contract. Deliver a minimal working experiment and a short README with installation and usage instructions.
```
